import type { SupabaseClient } from "@supabase/supabase-js";
import { inlineKeyboard, sendMessage, sendPhoto } from "./api";
import { getSession, setSession, clearSession } from "./session";
import { resolveMessagePhotoUrl } from "./photo-utils";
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

  await setSession(db, telegramUserId, { state: "awaiting_post_image", data: { postDraft: {} } });
  await sendMessage(chatId, t(lang, "composer.intro"));
  await sendMessage(chatId, t(lang, "composer.askImage"));
}

/** Handles a photo message while composing a post. Returns true if it consumed the message. */
export async function handleComposerPhoto(db: SupabaseClient, message: TgMessage, lang: Lang): Promise<boolean> {
  const telegramUserId = message.from?.id;
  const chatId = message.chat.id;
  if (!telegramUserId) return false;

  const session = await getSession(db, telegramUserId);
  if (session.state !== "awaiting_post_image") return false;

  console.log("[post] image received");
  const imageUrl = await resolveMessagePhotoUrl(message);
  await setSession(db, telegramUserId, {
    state: "awaiting_post_name",
    data: { postDraft: { ...session.data.postDraft, imageUrl: imageUrl ?? undefined } },
  });
  await sendMessage(chatId, t(lang, "composer.askName"));
  return true;
}

async function askColor(chatId: number, lang: Lang) {
  await sendMessage(chatId, t(lang, "composer.askColor"), {
    replyMarkup: inlineKeyboard([[{ text: t(lang, "composer.skipBtn"), callback_data: "composer:skipcolor" }]]),
  });
}

async function askSize(chatId: number, lang: Lang) {
  await sendMessage(chatId, t(lang, "composer.askSize"), {
    replyMarkup: inlineKeyboard([[{ text: t(lang, "composer.notApplicableBtn"), callback_data: "composer:skipsize" }]]),
  });
}

async function askDeliveryYesNo(chatId: number, lang: Lang) {
  await sendMessage(chatId, t(lang, "composer.askDeliveryYesNo"), {
    replyMarkup: inlineKeyboard([
      [
        { text: t(lang, "composer.yesBtn"), callback_data: "composer:deliveryyes" },
        { text: t(lang, "composer.noBtn"), callback_data: "composer:deliveryno" },
      ],
    ]),
  });
}

async function askContact(db: SupabaseClient, chatId: number, telegramUserId: number, lang: Lang) {
  // The caller always calls this right after moving the draft along (delivery
  // yes/no) with state left at "idle" — flip to awaiting_post_contact here so
  // a seller who ignores the Use/Change buttons and just types a contact
  // directly (allowed by spec) is still captured by handleComposerText.
  const session = await getSession(db, telegramUserId);
  await setSession(db, telegramUserId, { state: "awaiting_post_contact", data: session.data });

  const shop = await getSellerShop(db, telegramUserId);
  if (shop?.telegram_username) {
    await sendMessage(chatId, t(lang, "composer.usePreviousContact", shop.telegram_username), {
      replyMarkup: inlineKeyboard([
        [
          { text: t(lang, "composer.useBtn"), callback_data: "composer:usecontact" },
          { text: t(lang, "composer.changeContactBtn"), callback_data: "composer:changecontact" },
        ],
      ]),
    });
    return;
  }
  await sendMessage(chatId, t(lang, "composer.askContact"));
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
    await setSession(db, telegramUserId, { state: "awaiting_post_image", data: { postDraft: draft } });
    await sendMessage(chatId, t(lang, "composer.askImage"));
    return true;
  }
  if (state === "awaiting_post_color") {
    await setSession(db, telegramUserId, { state: "awaiting_post_name", data: { postDraft: draft } });
    await sendMessage(chatId, t(lang, "composer.askName"));
    return true;
  }
  if (state === "awaiting_post_size") {
    await setSession(db, telegramUserId, { state: "awaiting_post_color", data: { postDraft: draft } });
    await askColor(chatId, lang);
    return true;
  }
  if (state === "awaiting_post_price") {
    await setSession(db, telegramUserId, { state: "awaiting_post_size", data: { postDraft: draft } });
    await askSize(chatId, lang);
    return true;
  }
  if (state === "awaiting_post_delivery_details") {
    await setSession(db, telegramUserId, { state: "idle", data: { postDraft: draft } });
    await askDeliveryYesNo(chatId, lang);
    return true;
  }
  if (state === "awaiting_post_contact") {
    if (draft.deliveryAvailable) {
      await setSession(db, telegramUserId, { state: "awaiting_post_delivery_details", data: { postDraft: draft } });
      await sendMessage(chatId, t(lang, "composer.askDeliveryDetails"));
    } else {
      await setSession(db, telegramUserId, { state: "idle", data: { postDraft: draft } });
      await askDeliveryYesNo(chatId, lang);
    }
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

  if (session.state === "awaiting_post_image") {
    if (isSkipToken(text)) {
      await setSession(db, telegramUserId, { state: "awaiting_post_name", data: { postDraft: draft } });
      await sendMessage(chatId, t(lang, "composer.askName"));
      return true;
    }
    return false; // not a skip and not a photo — let the fallback explain what to do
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
    await setSession(db, telegramUserId, { state: "awaiting_post_color", data: { postDraft: { ...draft, name: text } } });
    await askColor(chatId, lang);
    return true;
  }

  if (session.state === "awaiting_post_color") {
    if (isSkipToken(text)) {
      await setSession(db, telegramUserId, { state: "awaiting_post_size", data: { postDraft: draft } });
      await askSize(chatId, lang);
      return true;
    }
    await setSession(db, telegramUserId, { state: "awaiting_post_size", data: { postDraft: { ...draft, colors: [text] } } });
    await askSize(chatId, lang);
    return true;
  }

  if (session.state === "awaiting_post_size") {
    if (isSkipToken(text)) {
      await setSession(db, telegramUserId, { state: "awaiting_post_price", data: { postDraft: draft } });
      await sendMessage(chatId, t(lang, "composer.askPrice"));
      return true;
    }
    const sizes = text.split(",").map((s) => s.trim()).filter(Boolean);
    await setSession(db, telegramUserId, { state: "awaiting_post_price", data: { postDraft: { ...draft, sizes } } });
    await sendMessage(chatId, t(lang, "composer.askPrice"));
    return true;
  }

  if (session.state === "awaiting_post_price") {
    // Price is required — same rule as name: never accept skip, never
    // invent it, always come from the seller's own text.
    if (isSkipToken(text)) {
      await sendMessage(chatId, t(lang, "composer.priceRequired"));
      return true;
    }
    const num = Number(text.replace(/[^\d]/g, ""));
    if (!num) {
      await sendMessage(chatId, t(lang, "composer.invalidPrice"));
      return true;
    }
    await setSession(db, telegramUserId, { state: "idle", data: { postDraft: { ...draft, price: num } } });
    await askDeliveryYesNo(chatId, lang);
    return true;
  }

  if (session.state === "awaiting_post_delivery_details") {
    if (isSkipToken(text)) {
      await setSession(db, telegramUserId, { state: "idle", data: { postDraft: draft } });
      await askContact(db, chatId, telegramUserId, lang);
      return true;
    }
    await setSession(db, telegramUserId, { state: "idle", data: { postDraft: { ...draft, delivery: text } } });
    await askContact(db, chatId, telegramUserId, lang);
    return true;
  }

  if (session.state === "awaiting_post_contact") {
    const contact = text.startsWith("@") || /^\+?\d/.test(text) ? text : `@${text}`;
    await setSession(db, telegramUserId, { state: "idle", data: { postDraft: { ...draft, sellerContact: contact } } });
    await sendMessage(chatId, t(lang, "composer.chooseStyle"), { replyMarkup: styleKeyboard("composer:style") });
    return true;
  }

  if (session.state === "awaiting_post_edit_field" && draft.telegramPostId && draft.editField) {
    await applyEditAndRegenerate(db, chatId, telegramUserId, lang, draft.telegramPostId, draft.editField, text);
    return true;
  }

  return false;
}

/** Handles the composer's Skip/Not-applicable/Yes/No/Use/Change inline buttons. */
export async function handleComposerButton(db: SupabaseClient, action: string, chatId: number, telegramUserId: number, lang: Lang) {
  const session = await getSession(db, telegramUserId);
  const draft = session.data.postDraft ?? {};

  if (action === "skipcolor") {
    await setSession(db, telegramUserId, { state: "awaiting_post_size", data: { postDraft: draft } });
    await askSize(chatId, lang);
    return;
  }
  if (action === "skipsize") {
    await setSession(db, telegramUserId, { state: "awaiting_post_price", data: { postDraft: draft } });
    await sendMessage(chatId, t(lang, "composer.askPrice"));
    return;
  }
  if (action === "deliveryyes") {
    await setSession(db, telegramUserId, { state: "awaiting_post_delivery_details", data: { postDraft: { ...draft, deliveryAvailable: true } } });
    await sendMessage(chatId, t(lang, "composer.askDeliveryDetails"));
    return;
  }
  if (action === "deliveryno") {
    await setSession(db, telegramUserId, { state: "idle", data: { postDraft: { ...draft, deliveryAvailable: false } } });
    await askContact(db, chatId, telegramUserId, lang);
    return;
  }
  if (action === "usecontact") {
    const shop = await getSellerShop(db, telegramUserId);
    await setSession(db, telegramUserId, { state: "idle", data: { postDraft: { ...draft, sellerContact: shop?.telegram_username ?? undefined } } });
    await sendMessage(chatId, t(lang, "composer.chooseStyle"), { replyMarkup: styleKeyboard("composer:style") });
    return;
  }
  if (action === "changecontact") {
    await setSession(db, telegramUserId, { state: "awaiting_post_contact", data: { postDraft: draft } });
    await sendMessage(chatId, t(lang, "composer.askContact"));
    return;
  }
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
    const num = Number(value.replace(/[^\d]/g, ""));
    if (!num) {
      await sendMessage(chatId, t(lang, "composer.invalidPrice"));
      return;
    }
    update.price = num;
  } else if (field === "name") {
    if (value.length < 2) {
      await sendMessage(chatId, t(lang, "connect.nameTooShort"));
      return;
    }
    update.name = value;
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
  await sendMessage(chatId, t(lang, "composer.generating"));
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";

  try {
    const post = await generateTelegramPost(db, product, style, lang, appUrl, existingPostId, options, timer);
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

  const caption = post.caption ?? "";
  if (post.preview_image_url) {
    await sendPhoto(chatId, post.preview_image_url, { caption, replyMarkup: inlineKeyboard(buttons) });
  } else {
    await sendMessage(chatId, caption, { replyMarkup: inlineKeyboard(buttons) });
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
    currency: "UZS",
    description: null,
    category: null,
    sizes: draft.sizes ?? [],
    colors: draft.colors ?? [],
    deliveryInfo: draft.deliveryAvailable ? (draft.delivery ?? null) : null,
    paymentInfo: null,
    brandName: null,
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
