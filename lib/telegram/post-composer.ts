import type { SupabaseClient } from "@supabase/supabase-js";
import { editMessageText, inlineKeyboard, sendMessage, sendPhoto } from "./api";
import { getSession, setSession, clearSession } from "./session";
import { resolveMessagePhotoUrl } from "./photo-utils";
import { extractProduct } from "@/lib/ai";
import { findProductImageUrl, hasSpecificModel } from "@/lib/ai/product-image-search";
import { identifyProductNameFromImage, looksLikeIncompleteName } from "@/lib/ai/product-vision";
import { normalizeProductName } from "@/lib/ai/product-normalize";
import { upsertManualProduct } from "@/lib/products/manual";
import {
  findStaleGeneration,
  generateTelegramPost,
  GenerationCancelledError,
  GenerationFailedError,
  publishTelegramPost,
} from "./post-generation";
import { startGenerationTimer } from "./generation-timer";
import { t, type Lang, type MessageKey } from "./i18n";
import { TELEGRAM_POST_STYLES } from "@/lib/constants";
import type { PostDraft, PostEditField } from "./session";
import type { TgMessage } from "./types";
import type { Product, TelegramPost, TelegramPostStyle } from "@/types";

// Recognized as "skip this optional field" whether typed or tapped — the
// spec explicitly requires free-typed synonyms to work the same as the
// Skip/Not applicable buttons (color, size, delivery details).
const SKIP_TOKENS = new Set(["/skip", "yo'q", "yoq", "yo`q", "kerak emas", "not applicable", "n/a", "нет", "не нужно"]);
function isSkipToken(text: string): boolean {
  return SKIP_TOKENS.has(text.trim().toLowerCase());
}

async function getSellerShop(db: SupabaseClient, telegramUserId: number) {
  const { data } = await db.from("shops").select("*").eq("telegram_owner_id", telegramUserId).maybeSingle();
  if (data) return data;

  // Composing a post shouldn't require connecting a channel first — a bare
  // shop is created on the fly and only matters once the seller actually
  // publishes (at which point they'll need a connected channel anyway).
  const { data: created, error } = await db.from("shops").insert({ telegram_owner_id: telegramUserId, name: "My Shop", slug: `shop-${telegramUserId}` }).select("*").maybeSingle();
  if (created) return created;
  console.error("[post] could not auto-create a shop:", error?.message);
  return null;
}

function styleKeyboard(prefix: string) {
  return inlineKeyboard(
    TELEGRAM_POST_STYLES.reduce<{ text: string; callback_data: string }[][]>((rows, s, i) => {
      const btn = { text: `${s.emoji} ${s.label}`, callback_data: `${prefix}:${s.id}` };
      if (i % 2 === 0) rows.push([btn]);
      else rows[rows.length - 1].push(btn);
      return rows;
    }, [])
  );
}

export async function startPostComposer(db: SupabaseClient, chatId: number, telegramUserId: number, lang: Lang) {
  // Stale-generation recovery: if an earlier attempt got stuck (a crash, a
  // dev-server restart, or a Gemini call that hung before timeouts existed)
  // and its telegram_posts row has sat in "generating" for 2+ minutes,
  // don't silently start a fresh draft on top of it or leave it invisible —
  // offer to recover it.
  const stale = await findStaleGeneration(db, telegramUserId);
  if (stale) {
    await sendMessage(chatId, t(lang, "composer.staleGeneration"), {
      replyMarkup: inlineKeyboard([
        [{ text: t(lang, "composer.retryBtn"), callback_data: `post:retry:${stale.id}` }],
        [{ text: t(lang, "composer.editBtn"), callback_data: `post:editmenu:${stale.id}` }],
        [{ text: t(lang, "composer.cancelBtn"), callback_data: `post:cancel:${stale.id}` }],
      ]),
    });
    return;
  }

  await setSession(db, telegramUserId, { state: "awaiting_post_input", data: { postDraft: {} } });
  await sendMessage(chatId, t(lang, "composer.intro"));
}

/**
 * Merges whatever extractProduct() (lib/ai/extract.ts — the same
 * deterministic, zero-network parser used for channel-post ingestion) finds
 * in a free-text caption into the draft. Never overwrites a field the
 * seller already gave with nothing — only fills gaps.
 */
/**
 * extractProduct() guesses the "name" from the first non-empty line,
 * whatever it is — fine for a real channel-post caption (which always
 * leads with the product name), but a seller here might send a message
 * that's JUST a price or delivery note first. Reject a "name" that's
 * really just digits/currency with nothing else, so that still correctly
 * falls through to the explicit "what's the name?" follow-up instead of
 * silently using "850000 so'm" as the product name.
 */
function looksLikeRealName(name: string): boolean {
  if (!name) return false;
  const withoutNumbersAndCurrency = name
    .replace(/[\d.,\s]/g, "")
    .replace(/\b(so'?m|сум|uzs|usd|eur|rub)\b/gi, "")
    .replace(/[$€₽]/g, "");
  return withoutNumbersAndCurrency.trim().length >= 3;
}

function mergeParsedIntoDraft(draft: PostDraft, text: string): PostDraft {
  if (!text.trim()) return draft;
  const parsed = extractProduct(text);
  const parsedName = looksLikeRealName(parsed.name) ? parsed.name : undefined;
  return {
    ...draft,
    name: draft.name || parsedName,
    price: draft.price ?? parsed.price ?? undefined,
    currency: draft.currency ?? (parsed.price !== null ? parsed.currency ?? undefined : undefined),
    oldPrice: draft.oldPrice ?? parsed.oldPrice ?? undefined,
    colors: draft.colors?.length ? draft.colors : parsed.colors,
    sizes: draft.sizes?.length ? draft.sizes : parsed.sizes,
    deliveryAvailable: draft.deliveryAvailable || parsed.deliveryAvailable,
    delivery: draft.delivery || parsed.deliveryInfo || undefined,
    sellerContact: draft.sellerContact || parsed.sellerContact || undefined,
    // Keep the seller's own raw message too, not just the structured fields
    // extractProduct() pulls out — a free-form spec dump ("video karta rtx
    // 4050 monitor oled 4k protsessr amd rayzn") has real information no
    // fixed field captures. The caption generator's prompt asks Gemini to
    // turn whatever's genuinely new in here into properly labeled feature
    // lines itself (RAM/storage/CPU/panel type/material/...), while
    // ignoring whatever just repeats the structured fields above.
    description: appendSellerText(draft.description, text),
  };
}

/**
 * Keeps every raw message the seller sent, in order — the caption reads all
 * attributes from it, so a detail typed in a follow-up answer is never lost.
 */
function appendSellerText(description: string | undefined, text: string): string {
  const addition = text.trim();
  if (!description) return addition;
  if (!addition || description.split("\n").includes(addition)) return description;
  return `${description}\n${addition}`;
}

/**
 * Decides what happens after the seller's single combined message (or a
 * fallback answer) is merged into the draft — this is the whole point of
 * not asking step by step: only ask for whatever is STILL missing (just
 * name, or just price, or neither), otherwise go straight to the style
 * picker. Optional fields (color/size/delivery/contact) are used if found,
 * silently skipped otherwise — the seller can always add them later via
 * "✏️ Tahrirlash" on the generated post.
 */
async function askContact(db: SupabaseClient, chatId: number, telegramUserId: number, lang: Lang, draft: PostDraft) {
  await setSession(db, telegramUserId, { state: "awaiting_post_contact", data: { postDraft: draft } });
  await sendMessage(chatId, t(lang, "composer.askContact"));
}

/** Shows the style picker. While it is up, a photo the seller sends is still accepted (see handleComposerPhoto). */
async function sendStylePicker(chatId: number, lang: Lang) {
  await sendMessage(chatId, t(lang, "composer.chooseStyle"), { replyMarkup: styleKeyboard("composer:style") });
}

/** Photo-choice question (or straight to the style picker if a photo was already given) — the last step once name/price/contact are settled. */
async function proceedToPhotoOrStyle(db: SupabaseClient, chatId: number, telegramUserId: number, lang: Lang, draft: PostDraft) {
  await setSession(db, telegramUserId, { state: "idle", data: { postDraft: draft } });

  if (draft.imageUrl) {
    await sendStylePicker(chatId, lang);
    return;
  }

  await sendMessage(chatId, t(lang, "composer.askPhotoChoice"), {
    replyMarkup: inlineKeyboard([
      [
        { text: t(lang, "composer.withPhotoBtn"), callback_data: "composer:photoyes" },
        { text: t(lang, "composer.withoutPhotoBtn"), callback_data: "composer:photono" },
      ],
    ]),
  });
}

async function proceedAfterInput(db: SupabaseClient, chatId: number, telegramUserId: number, lang: Lang, draft: PostDraft) {
  if (!draft.name || draft.name.trim().length < 2) {
    await setSession(db, telegramUserId, { state: "awaiting_post_name", data: { postDraft: draft } });
    await sendMessage(chatId, t(lang, "composer.askName"));
    return;
  }

  // Product understanding layer: turn whatever the seller typed as the name
  // ("nomi iphone 17 pro max", or just "iphone") into a clean, structured
  // title + brand + category + confidence — see lib/ai/product-normalize.ts.
  // Deterministic and free, so it's safe to re-run every time this is
  // called (idempotent on an already-clean name).
  console.log(`[product] raw input: "${draft.name}"`);
  const normalized = normalizeProductName(draft.name);
  console.log(
    `[product] normalized title="${normalized.fullDisplayName}" category=${normalized.category} confidence=${normalized.confidence}`
  );
  draft = { ...draft, name: normalized.fullDisplayName, brandName: normalized.brand ?? undefined, category: normalized.category ?? undefined, nameConfidence: normalized.confidence };

  if (draft.price === undefined || draft.price === null) {
    await setSession(db, telegramUserId, { state: "awaiting_post_price", data: { postDraft: draft } });
    await sendMessage(chatId, t(lang, "composer.askPrice"));
    return;
  }

  // A saved contact from a previous post fills in silently, no question
  // asked. But if there's neither a contact in this message NOR a saved
  // default, a post with no way for customers to order isn't useful —
  // contact is required here (same as name/price), not skippable.
  if (!draft.sellerContact) {
    const shop = await getSellerShop(db, telegramUserId);
    if (shop?.telegram_username) {
      await proceedToPhotoOrStyle(db, chatId, telegramUserId, lang, { ...draft, sellerContact: shop.telegram_username });
      return;
    }
    await askContact(db, chatId, telegramUserId, lang, draft);
    return;
  }

  await proceedToPhotoOrStyle(db, chatId, telegramUserId, lang, draft);
}

/**
 * "🖼 Rasm bilan" / "🚫 Rasmsiz" — the seller didn't upload a photo, so this
 * decides whether the post needs one at all. "With photo" triggers a
 * vision-verified internet search (findProductImageUrl) using the name/color
 * already collected; if nothing is verified, the seller is told so and can
 * send their own photo or continue with the no-image template.
 */
export async function handlePhotoChoiceCallback(db: SupabaseClient, wantsPhoto: boolean, chatId: number, telegramUserId: number, lang: Lang) {
  const session = await getSession(db, telegramUserId);
  const draft = session.data.postDraft ?? {};

  if (!wantsPhoto) {
    await setSession(db, telegramUserId, { state: "idle", data: { postDraft: { ...draft, awaitingPhoto: false } } });
    await sendStylePicker(chatId, lang);
    return;
  }

  // Search only for a specific model: for a bare "iphone" or "krossovka" there
  // is no single right photo, and a random one would misrepresent the product.
  let found: string | null = null;
  if (draft.name && (draft.nameConfidence === "exact" || hasSpecificModel(draft.name))) {
    await sendMessage(chatId, t(lang, "composer.searchingPhoto"));
    found = await findProductImageUrl({ productName: draft.name, color: draft.colors?.[0] ?? null, category: draft.category ?? null });
  } else {
    console.log(`[preview] skipping photo search, no specific model (confidence=${draft.nameConfidence ?? "unknown"})`);
  }

  await setSession(db, telegramUserId, {
    state: "idle",
    data: { postDraft: { ...draft, imageUrl: found ?? draft.imageUrl, awaitingPhoto: !found } },
  });
  if (!found) await sendMessage(chatId, t(lang, "composer.photoNotFound"));
  await sendStylePicker(chatId, lang);
}

/** Handles a photo message while composing a post — the caption (if any) is parsed for every other field in one pass. Returns true if it consumed the message. */
export async function handleComposerPhoto(db: SupabaseClient, message: TgMessage, lang: Lang): Promise<boolean> {
  const telegramUserId = message.from?.id;
  const chatId = message.chat.id;
  if (!telegramUserId) return false;

  const session = await getSession(db, telegramUserId);
  const answering = ["awaiting_post_input", "awaiting_post_name", "awaiting_post_price", "awaiting_post_contact"].includes(session.state);
  // The style picker is up and no photo was found — the seller sends their own.
  const lateForStyle = session.state === "idle" && Boolean(session.data.postDraft?.awaitingPhoto);
  if (!answering && !lateForStyle) return false;

  console.log("[post] image received");
  const imageUrl = await resolveMessagePhotoUrl(message);
  const draft = mergeParsedIntoDraft(session.data.postDraft ?? {}, message.caption ?? "");
  let finalName = draft.name;

  // The seller's typed name is sometimes just a fragment ("17", "17
  // promax") when the photo itself makes the exact model obvious — read
  // the photo to complete/confirm it. Only fires for names that actually
  // look incomplete, so a normal, already-clear name never pays for the
  // extra Gemini call.
  if (imageUrl && draft.name && looksLikeIncompleteName(draft.name)) {
    const identified = await identifyProductNameFromImage(imageUrl, draft.name);
    if (identified) finalName = identified;
  }

  await proceedAfterInput(db, chatId, telegramUserId, lang, { ...draft, name: finalName, imageUrl: imageUrl ?? draft.imageUrl, awaitingPhoto: false });
  return true;
}

/**
 * "/back" support for the text-driven composer steps — returns to the
 * previous question, re-prompting for it (per spec: unsupported steps
 * should never break the state machine, they just don't handle /back).
 */
async function handleComposerBack(
  db: SupabaseClient,
  chatId: number,
  telegramUserId: number,
  lang: Lang,
  state: string,
  draft: PostDraft
): Promise<boolean> {
  if (state === "awaiting_post_name") {
    await setSession(db, telegramUserId, { state: "awaiting_post_input", data: { postDraft: draft } });
    await sendMessage(chatId, t(lang, "composer.intro"));
    return true;
  }
  if (state === "awaiting_post_price") {
    await setSession(db, telegramUserId, { state: "awaiting_post_name", data: { postDraft: draft } });
    await sendMessage(chatId, t(lang, "composer.askName"));
    return true;
  }
  if (state === "awaiting_post_contact") {
    await setSession(db, telegramUserId, { state: "awaiting_post_price", data: { postDraft: draft } });
    await sendMessage(chatId, t(lang, "composer.askPrice"));
    return true;
  }
  return false;
}

/** Handles text replies during the composer flow. Returns true if consumed. */
export async function handleComposerText(db: SupabaseClient, message: TgMessage, lang: Lang): Promise<boolean> {
  const telegramUserId = message.from?.id;
  const chatId = message.chat.id;
  if (!telegramUserId || !message.text) return false;

  const session = await getSession(db, telegramUserId);
  const text = message.text.trim();
  const draft = session.data.postDraft ?? {};

  // /back is conversation-aware, not a global command — only intercept it
  // while an active composer step is in progress, and only for steps where
  // going back is well-defined (see handleComposerBack).
  if (text === "/back" && session.state.startsWith("awaiting_post_")) {
    if (await handleComposerBack(db, chatId, telegramUserId, lang, session.state, draft)) return true;
  }

  if (session.state === "awaiting_post_input") {
    // One message, everything at once — photo optional. extractProduct()
    // pulls name/price/color/size/delivery/contact out of free text; only
    // whatever's genuinely missing gets a follow-up question.
    await proceedAfterInput(db, chatId, telegramUserId, lang, mergeParsedIntoDraft(draft, text));
    return true;
  }

  if (session.state === "awaiting_post_name") {
    // Name is required — /skip (and its synonyms) must not be accepted as
    // "no name", and must not be taken literally as the product's name.
    if (isSkipToken(text)) {
      await sendMessage(chatId, t(lang, "composer.nameRequired"));
      return true;
    }
    if (text.length < 2) {
      await sendMessage(chatId, t(lang, "connect.nameTooShort"));
      return true;
    }
    // "iphone 15 pro 256gb qora" answers the question and carries specs too.
    const withName = mergeParsedIntoDraft({ ...draft, name: text }, text);
    await proceedAfterInput(db, chatId, telegramUserId, lang, withName);
    return true;
  }

  if (session.state === "awaiting_post_price") {
    // Price is required — same rule as name: never accept skip, never
    // invent it, always come from the seller's own text.
    if (isSkipToken(text)) {
      await sendMessage(chatId, t(lang, "composer.priceRequired"));
      return true;
    }
    // "20 million, rangi qora" must not be read by gluing all its digits together.
    const parsedAnswer = extractProduct(text);
    const num = parsedAnswer.price ?? Number(text.replace(/[^\d]/g, ""));
    if (!num) {
      await sendMessage(chatId, t(lang, "composer.invalidPrice"));
      return true;
    }
    await proceedAfterInput(db, chatId, telegramUserId, lang, mergeParsedIntoDraft({ ...draft, price: num }, text));
    return true;
  }

  if (session.state === "awaiting_post_contact") {
    // Required — same rule as name/price: a post with no way to order
    // isn't useful, so /skip (and its synonyms) is rejected here, not
    // silently accepted as "no contact".
    if (isSkipToken(text)) {
      await sendMessage(chatId, t(lang, "composer.contactRequired"));
      return true;
    }
    // "@seller garantiya 1 oy": only the handle/number is the contact.
    const found = extractProduct(text).sellerContact;
    const contact = found ?? (text.startsWith("@") || /^\+?\d/.test(text) ? text : `@${text}`);
    // A bare handle is only the contact; a longer answer may carry more details.
    const description = /\s/.test(text) && !/^\+?[\d\s-]+$/.test(text) ? appendSellerText(draft.description, text) : draft.description;
    await proceedToPhotoOrStyle(db, chatId, telegramUserId, lang, { ...draft, description, sellerContact: contact });
    return true;
  }

  if (session.state === "awaiting_post_edit_field" && draft.telegramPostId && draft.editField) {
    await applyEditAndRegenerate(db, chatId, telegramUserId, lang, draft.telegramPostId, draft.editField, text);
    return true;
  }

  return false;
}

async function applyEditAndRegenerate(
  db: SupabaseClient,
  chatId: number,
  telegramUserId: number,
  lang: Lang,
  telegramPostId: string,
  field: PostEditField,
  value: string
) {
  const { data: post } = await db.from("telegram_posts").select("*, products(*)").eq("id", telegramPostId).single();
  if (!post) {
    await clearSession(db, telegramUserId);
    await sendMessage(chatId, t(lang, "productCard.notFound"));
    return;
  }

  if (field === "caption") {
    await db.from("telegram_posts").update({ caption: value, status: "ready" }).eq("id", telegramPostId);
    await clearSession(db, telegramUserId);
    const { data: updatedPost } = await db.from("telegram_posts").select("*").eq("id", telegramPostId).single();
    await sendPreview(chatId, lang, updatedPost as TelegramPost);
    return;
  }

  const update: Record<string, unknown> = {};
  if (field === "price") {
    const num = extractProduct(value).price ?? Number(value.replace(/[^\d]/g, ""));
    if (!num) {
      await sendMessage(chatId, t(lang, "composer.invalidPrice"));
      return;
    }
    update.price = num;
    update.currency = extractProduct(value).currency ?? "UZS";
  } else if (field === "name") {
    if (value.length < 2) {
      await sendMessage(chatId, t(lang, "connect.nameTooShort"));
      return;
    }
    const normalized = normalizeProductName(value);
    update.name = normalized.fullDisplayName;
    if (normalized.brand) update.brand_name = normalized.brand;
    if (normalized.category) update.category = normalized.category;
  } else if (field === "delivery") {
    update.delivery_info = value;
  } else if (field === "contact") {
    update.seller_contact = value.startsWith("@") || /^\+?\d/.test(value) ? value : `@${value}`;
  } else if (field === "color") {
    update.colors = [value];
  } else if (field === "sizes") {
    update.sizes = value.split(",").map((s) => s.trim()).filter(Boolean);
  } else {
    update.description = value;
  }

  await db.from("products").update(update).eq("id", post.product_id);
  await clearSession(db, telegramUserId);

  const { data: product } = await db.from("products").select("*, product_images(*)").eq("id", post.product_id).single();
  await regenerateAndSend(db, chatId, telegramUserId, lang, product as Product, post.style, post.id);
}

/**
 * Shared failure handling for every call site that runs generateTelegramPost
 * directly (the main composer flow, and "📢 Telegram Post" from a saved
 * product in product-library.ts) — the seller must NEVER be left with
 * nothing after "✨ Mahsulot tayyorlanmoqda...", whichever caller it was.
 */
export async function reportGenerationOutcome(
  chatId: number,
  lang: Lang,
  timer: { id: number },
  err: unknown
): Promise<void> {
  if (err instanceof GenerationCancelledError) {
    // The seller already got a cancellation reply from /cancel — send nothing further.
    return;
  }
  if (err instanceof GenerationFailedError) {
    console.error(`[generation#${timer.id}] unrecoverable, offering retry:`, err.message);
    await sendMessage(chatId, t(lang, "composer.generationFailed"), {
      replyMarkup: inlineKeyboard([
        [{ text: t(lang, "composer.retryBtn"), callback_data: `post:retry:${err.postId}` }],
        [{ text: t(lang, "composer.editDataBtn"), callback_data: `post:editmenu:${err.postId}` }],
        [{ text: t(lang, "composer.cancelBtn"), callback_data: `post:cancel:${err.postId}` }],
      ]),
    });
    return;
  }
  // Truly unexpected (not even GenerationFailedError, e.g. a bug outside
  // generateTelegramPost's own try/catch) — still never leave the seller
  // with nothing but the loading message.
  console.error(`[generation#${timer.id}] unexpected error outside generation pipeline:`, (err as Error).message);
  await sendMessage(chatId, t(lang, "composer.generationFailed"));
}

/**
 * Sends the initial "✨ Post tayyorlanmoqda... 0%" message and returns an
 * onProgress callback that edits that SAME message in place as generation
 * moves through its stages — a live percentage instead of a static line,
 * so waiting feels shorter even when generation itself takes a few
 * seconds. Best-effort: a failed edit (rate limit, message deleted) is
 * logged and swallowed, never allowed to break generation itself.
 */
export async function startProgressReporter(chatId: number, lang: Lang, timer: { id: number }) {
  const sent = await sendMessage(chatId, t(lang, "composer.generatingProgress", 0));
  const messageId = (sent as { message_id: number }).message_id;
  let lastPercent = 0;
  const onProgress = async (percent: number) => {
    if (percent <= lastPercent) return;
    lastPercent = percent;
    try {
      await editMessageText(chatId, messageId, t(lang, "composer.generatingProgress", percent));
    } catch (err) {
      console.warn(`[generation#${timer.id}] progress edit failed:`, (err as Error).message);
    }
  };
  return onProgress;
}

async function regenerateAndSend(
  db: SupabaseClient,
  chatId: number,
  telegramUserId: number,
  lang: Lang,
  product: Product,
  style: TelegramPostStyle,
  existingPostId?: string,
  options?: { text?: boolean; image?: boolean }
) {
  const timer = startGenerationTimer();
  const onProgress = await startProgressReporter(chatId, lang, timer);
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";

  try {
    const post = await generateTelegramPost(db, product, style, lang, appUrl, existingPostId, options, timer, onProgress);
    timer.mark("telegram preview send started");
    await sendPreview(chatId, lang, post);
    timer.mark("telegram preview sent");
    timer.mark("completed");
  } catch (err) {
    await reportGenerationOutcome(chatId, lang, timer, err);
  }
}

export async function sendPreview(chatId: number, lang: Lang, post: TelegramPost) {
  const buttons = [
    [{ text: t(lang, "composer.publishBtn"), callback_data: `post:publish:${post.id}` }],
    [
      { text: t(lang, "composer.editBtn"), callback_data: `post:editmenu:${post.id}` },
      { text: t(lang, "composer.regenerateTextBtn"), callback_data: `post:regentext:${post.id}` },
    ],
    [
      { text: t(lang, "composer.regeneratePreviewBtn"), callback_data: `post:regenimg:${post.id}` },
      { text: t(lang, "composer.changeStyleBtn"), callback_data: `post:restyle:${post.id}` },
    ],
    [{ text: t(lang, "composer.cancelBtn"), callback_data: `post:cancel:${post.id}` }],
  ];

  // parseMode: null — the caption is built from arbitrary product/seller
  // data (name, @username, free-typed delivery text...); a lone
  // unescaped _/*/`/[ in any of that would otherwise make Telegram's
  // Markdown parser reject the WHOLE message ("can't find end of the
  // entity"). The caption's own formatting is emoji/line-based, not
  // markdown syntax, so plain text loses nothing.
  const caption = post.caption ?? "";
  if (post.preview_image_url && caption.length <= 1024) {
    await sendPhoto(chatId, post.preview_image_url, { caption, parseMode: null, replyMarkup: inlineKeyboard(buttons) });
  } else {
    // Longer than Telegram's photo caption limit: same split as publishing.
    if (post.preview_image_url) await sendPhoto(chatId, post.preview_image_url);
    await sendMessage(chatId, caption, { parseMode: null, replyMarkup: inlineKeyboard(buttons) });
  }
}

/** The initial style pick (composer:style:<id>) — creates the product + first telegram_posts row. */
export async function handleInitialStyleCallback(db: SupabaseClient, style: TelegramPostStyle, chatId: number, telegramUserId: number, lang: Lang) {
  const session = await getSession(db, telegramUserId);
  const draft = session.data.postDraft;
  const shop = await getSellerShop(db, telegramUserId);

  if (!shop || !draft?.name || draft.price === undefined) {
    await sendMessage(chatId, t(lang, "composer.cancelled"));
    await clearSession(db, telegramUserId);
    return;
  }

  const product = await upsertManualProduct(db, {
    shopId: shop.id,
    name: draft.name,
    price: draft.price,
    oldPrice: draft.oldPrice ?? null,
    currency: draft.currency ?? "UZS",
    description: draft.description ?? null,
    category: draft.category ?? null,
    sizes: draft.sizes ?? [],
    colors: draft.colors ?? [],
    deliveryInfo: draft.deliveryAvailable ? (draft.delivery ?? null) : null,
    paymentInfo: null,
    brandName: draft.brandName ?? null,
    sellerContact: draft.sellerContact ?? null,
    ctaText: null,
    imageUrls: draft.imageUrl ? [draft.imageUrl] : [],
    publish: false,
  });

  // Save the contact as the seller's default so next time we can offer
  // "use previous contact?" instead of asking again.
  if (draft.sellerContact && draft.sellerContact !== shop.telegram_username) {
    await db.from("shops").update({ telegram_username: draft.sellerContact }).eq("id", shop.id);
  }

  const fullProduct = {
    ...product,
    product_images: draft.imageUrl ? [{ id: "", product_id: product.id, image_url: draft.imageUrl, sort_order: 0, telegram_file_id: null }] : [],
  };

  draft.awaitingPhoto = false;
  await setSession(db, telegramUserId, { state: "idle", data: { postDraft: { ...draft, productId: product.id } } });
  await regenerateAndSend(db, chatId, telegramUserId, lang, fullProduct, style);

  // Stash the just-created post id for later callbacks that read it from
  // session (multi-channel picker) — regenerateAndSend already sent the
  // preview; grab the row it created.
  const { data: latestPost } = await db
    .from("telegram_posts")
    .select("id")
    .eq("product_id", product.id)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (latestPost) {
    await setSession(db, telegramUserId, { state: "idle", data: { postDraft: { ...draft, productId: product.id, telegramPostId: latestPost.id } } });
  }
}

async function loadOwnedPost(db: SupabaseClient, postId: string, telegramUserId: number) {
  const { data: post } = await db.from("telegram_posts").select("*, shops!inner(telegram_owner_id)").eq("id", postId).maybeSingle();
  const owner = (post?.shops as unknown as { telegram_owner_id: number | null } | null)?.telegram_owner_id;
  if (!post || owner !== telegramUserId) return null;
  return post;
}

/** Regenerate-text / regenerate-image / change-style / edit-menu / cancel / publish callbacks, all keyed by telegramPostId. */
export async function handlePostCallback(db: SupabaseClient, action: string, postId: string, chatId: number, telegramUserId: number, lang: Lang) {
  const post = await loadOwnedPost(db, postId, telegramUserId);
  if (!post) {
    await sendMessage(chatId, t(lang, "productCard.notFound"));
    return;
  }

  if (action === "regentext" || action === "regenimg") {
    const { data: product } = await db.from("products").select("*, product_images(*)").eq("id", post.product_id).single();
    await regenerateAndSend(db, chatId, telegramUserId, lang, product as Product, post.style, post.id, {
      text: action === "regentext",
      image: action === "regenimg",
    });
    return;
  }

  if (action === "restyle") {
    await sendMessage(chatId, t(lang, "composer.chooseStyle"), { replyMarkup: styleKeyboard(`post:setstyle:${postId}`) });
    return;
  }

  if (action === "editmenu") {
    await sendMessage(chatId, t(lang, "composer.editWhat"), {
      replyMarkup: inlineKeyboard([
        [
          { text: t(lang, "product.field.name"), callback_data: `post:ef:${postId}:n` },
          { text: t(lang, "product.field.price"), callback_data: `post:ef:${postId}:p` },
        ],
        [
          { text: t(lang, "product.field.color"), callback_data: `post:ef:${postId}:co` },
          { text: t(lang, "product.field.sizes"), callback_data: `post:ef:${postId}:s` },
        ],
        [
          { text: t(lang, "product.field.delivery"), callback_data: `post:ef:${postId}:l` },
          { text: t(lang, "product.field.contact"), callback_data: `post:ef:${postId}:c` },
        ],
        [{ text: t(lang, "product.field.caption"), callback_data: `post:ef:${postId}:cap` }],
        [{ text: t(lang, "composer.backBtn"), callback_data: `post:back:${postId}` }],
      ]),
    });
    return;
  }

  if (action === "back") {
    await sendPreview(chatId, lang, post as TelegramPost);
    return;
  }

  if (action === "cancel") {
    await clearSession(db, telegramUserId);
    await sendMessage(chatId, t(lang, "menu.cancelled"));
    return;
  }

  if (action === "publish") {
    const { data: channels } = await db
      .from("telegram_channels")
      .select("id, channel_title, channel_username")
      .eq("shop_id", post.shop_id)
      .eq("status", "active");

    if (!channels || channels.length === 0) {
      await sendMessage(chatId, t(lang, "composer.noChannel"));
      return;
    }

    const session = await getSession(db, telegramUserId);
    await setSession(db, telegramUserId, { state: session.state, data: { ...session.data, postDraft: { ...session.data.postDraft, telegramPostId: postId } } });

    if (channels.length === 1) {
      await sendMessage(chatId, t(lang, "composer.confirmPublish", channels[0].channel_title || channels[0].channel_username || "Channel"), {
        parseMode: null,
        replyMarkup: inlineKeyboard([
          [
            { text: t(lang, "composer.sendBtn"), callback_data: `post:sendto:${channels[0].id}` },
            { text: t(lang, "composer.backBtn"), callback_data: `post:back:${postId}` },
          ],
        ]),
      });
      return;
    }

    await sendMessage(chatId, t(lang, "composer.whichChannel"), {
      replyMarkup: inlineKeyboard([
        ...channels.map((c) => [{ text: `📺 ${c.channel_title || c.channel_username || "Channel"}`, callback_data: `post:sendto:${c.id}` }]),
        [{ text: t(lang, "composer.cancelBtn"), callback_data: `post:back:${postId}` }],
      ]),
    });
  }
}

export async function handleSetStyleCallback(db: SupabaseClient, postId: string, style: TelegramPostStyle, chatId: number, telegramUserId: number, lang: Lang) {
  const post = await loadOwnedPost(db, postId, telegramUserId);
  if (!post) return;

  const { data: product } = await db.from("products").select("*, product_images(*)").eq("id", post.product_id).single();
  await regenerateAndSend(db, chatId, telegramUserId, lang, product as Product, style, postId);
}

/** "🔄 Try Again" — from either the stale-generation recovery message or the generation-failed message. Reuses the same row (postId) so it's a regenerate, not a new post. */
export async function handleRetryCallback(db: SupabaseClient, postId: string, chatId: number, telegramUserId: number, lang: Lang) {
  const post = await loadOwnedPost(db, postId, telegramUserId);
  if (!post) {
    await sendMessage(chatId, t(lang, "productCard.notFound"));
    return;
  }

  const { data: product } = await db.from("products").select("*, product_images(*)").eq("id", post.product_id).single();
  if (!product) {
    await sendMessage(chatId, t(lang, "productCard.notFound"));
    return;
  }
  await regenerateAndSend(db, chatId, telegramUserId, lang, product as Product, post.style, postId);
}

const EDIT_FIELD_CODES: Record<string, PostEditField> = {
  n: "name",
  p: "price",
  d: "description",
  l: "delivery",
  c: "contact",
  co: "color",
  s: "sizes",
  cap: "caption",
};

const EDIT_FIELD_PROMPTS: Record<PostEditField, MessageKey> = {
  name: "product.promptName",
  price: "product.promptPrice",
  description: "product.promptDescription",
  delivery: "product.promptDelivery",
  contact: "product.promptContact",
  color: "composer.promptColor",
  sizes: "composer.promptSizes",
  caption: "composer.promptCaption",
};

export async function handleEditFieldCallback(db: SupabaseClient, postId: string, fieldCode: string, chatId: number, telegramUserId: number, lang: Lang) {
  const field = EDIT_FIELD_CODES[fieldCode] ?? "description";
  const session = await getSession(db, telegramUserId);
  await setSession(db, telegramUserId, {
    state: "awaiting_post_edit_field",
    data: { postDraft: { ...session.data.postDraft, telegramPostId: postId, editField: field } },
  });
  await sendMessage(chatId, t(lang, EDIT_FIELD_PROMPTS[field]));
}

export async function handleSendToChannelCallback(db: SupabaseClient, channelDbId: string, chatId: number, telegramUserId: number, lang: Lang) {
  const session = await getSession(db, telegramUserId);
  const postId = session.data.postDraft?.telegramPostId;
  if (!postId) {
    await sendMessage(chatId, t(lang, "productCard.notFound"));
    return;
  }
  await doPublish(db, chatId, lang, postId, channelDbId, telegramUserId);
}

async function doPublish(db: SupabaseClient, chatId: number, lang: Lang, postId: string, channelDbId: string, telegramUserId: number) {
  const { data: channel } = await db.from("telegram_channels").select("channel_username").eq("id", channelDbId).maybeSingle();

  await sendMessage(chatId, t(lang, "composer.publishing"));
  const result = await publishTelegramPost(db, postId, channelDbId);

  if (!result.ok) {
    await sendMessage(chatId, t(lang, "composer.publishFailed", result.error ?? "UNKNOWN"));
    return;
  }

  const { data: post } = await db.from("telegram_posts").select("shop_id").eq("id", postId).maybeSingle();
  if (post) await db.from("shops").update({ last_channel_id: channelDbId }).eq("id", post.shop_id);

  const buttons = [];
  if (channel?.channel_username && result.telegramMessageId) {
    buttons.push([{ text: t(lang, "composer.viewPostBtn"), url: `https://t.me/${channel.channel_username}/${result.telegramMessageId}` }]);
  }
  buttons.push([{ text: t(lang, "composer.createAnotherBtn"), callback_data: "post:createanother" }]);

  await clearSession(db, telegramUserId);
  const channelLabel = channel?.channel_username ? `@${channel.channel_username}` : "—";
  await sendMessage(chatId, t(lang, "composer.publishedSuccess", channelLabel), { replyMarkup: inlineKeyboard(buttons) });
}
