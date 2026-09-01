import type { SupabaseClient } from "@supabase/supabase-js";
import { inlineKeyboard, sendMessage, sendPhoto } from "./api";
import { getSession, setSession, clearSession } from "./session";
import { resolveMessagePhotoUrl } from "./photo-utils";
import { upsertManualProduct } from "@/lib/products/manual";
import { generateTelegramPost, publishTelegramPost } from "./post-generation";
import { t, type Lang } from "./i18n";
import { TELEGRAM_POST_STYLES } from "@/lib/constants";
import type { TgMessage } from "./types";
import type { Product, TelegramPost, TelegramPostStyle } from "@/types";

async function getSellerShop(db: SupabaseClient, telegramUserId: number) {
  const { data } = await db.from("shops").select("id, plan").eq("telegram_owner_id", telegramUserId).maybeSingle();
  return data;
}

function styleKeyboard(prefix: "composer:style" | string) {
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
  const shop = await getSellerShop(db, telegramUserId);
  if (!shop) {
    await sendMessage(chatId, t(lang, "shops.none"));
    return;
  }

  await setSession(db, telegramUserId, { state: "awaiting_post_image", data: { postDraft: {} } });
  await sendMessage(chatId, t(lang, "composer.askImage"));
}

/** Handles a photo message while composing a post. Returns true if it consumed the message. */
export async function handleComposerPhoto(db: SupabaseClient, message: TgMessage, lang: Lang): Promise<boolean> {
  const telegramUserId = message.from?.id;
  const chatId = message.chat.id;
  if (!telegramUserId) return false;

  const session = await getSession(db, telegramUserId);
  if (session.state !== "awaiting_post_image") return false;

  const imageUrl = await resolveMessagePhotoUrl(message);
  await setSession(db, telegramUserId, {
    state: "awaiting_post_name",
    data: { postDraft: { ...session.data.postDraft, imageUrl: imageUrl ?? undefined } },
  });
  await sendMessage(chatId, t(lang, "composer.askName"));
  return true;
}

/** Handles text replies during the composer flow (name/price/info/skip/edit). Returns true if consumed. */
export async function handleComposerText(db: SupabaseClient, message: TgMessage, lang: Lang): Promise<boolean> {
  const telegramUserId = message.from?.id;
  const chatId = message.chat.id;
  if (!telegramUserId || !message.text) return false;

  const session = await getSession(db, telegramUserId);
  const text = message.text.trim();
  const draft = session.data.postDraft ?? {};

  if (session.state === "awaiting_post_image" && text === "/skip") {
    await setSession(db, telegramUserId, { state: "awaiting_post_name", data: { postDraft: draft } });
    await sendMessage(chatId, t(lang, "composer.askName"));
    return true;
  }

  if (session.state === "awaiting_post_name") {
    if (text.length < 2) {
      await sendMessage(chatId, t(lang, "connect.nameTooShort"));
      return true;
    }
    await setSession(db, telegramUserId, { state: "awaiting_post_price", data: { postDraft: { ...draft, name: text } } });
    await sendMessage(chatId, t(lang, "composer.askPrice"));
    return true;
  }

  if (session.state === "awaiting_post_price") {
    const num = Number(text.replace(/[^\d]/g, ""));
    if (!num) {
      await sendMessage(chatId, t(lang, "composer.invalidPrice"));
      return true;
    }
    await setSession(db, telegramUserId, { state: "awaiting_post_info", data: { postDraft: { ...draft, price: num } } });
    await sendMessage(chatId, t(lang, "composer.askInfo"));
    return true;
  }

  if (session.state === "awaiting_post_info") {
    const description = text === "/skip" ? undefined : text;
    await setSession(db, telegramUserId, { state: "awaiting_post_sizes", data: { postDraft: { ...draft, description } } });
    await sendMessage(chatId, t(lang, "composer.askSizes"));
    return true;
  }

  if (session.state === "awaiting_post_sizes") {
    let sizes: string[] | undefined;
    let colors: string[] | undefined;
    if (text !== "/skip") {
      const [sizesPart, colorsPart] = text.split("/");
      sizes = sizesPart.split(",").map((s) => s.trim()).filter(Boolean);
      if (colorsPart) colors = colorsPart.split(",").map((c) => c.trim()).filter(Boolean);
    }
    await setSession(db, telegramUserId, { state: "awaiting_post_delivery", data: { postDraft: { ...draft, sizes, colors } } });
    await sendMessage(chatId, t(lang, "composer.askDelivery"));
    return true;
  }

  if (session.state === "awaiting_post_delivery") {
    const delivery = text === "/skip" ? undefined : text;
    const nextDraft = { ...draft, delivery };
    await setSession(db, telegramUserId, { state: "idle", data: { postDraft: nextDraft } });
    await sendMessage(chatId, t(lang, "composer.chooseStyle"), { replyMarkup: styleKeyboard("composer:style") });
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
  field: "name" | "price" | "description" | "delivery" | "contact",
  value: string
) {
  const { data: post } = await db.from("telegram_posts").select("*, products(*)").eq("id", telegramPostId).single();
  if (!post) {
    await clearSession(db, telegramUserId);
    await sendMessage(chatId, t(lang, "productCard.notFound"));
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
  } else {
    update.description = value;
  }

  await db.from("products").update(update).eq("id", post.product_id);
  await clearSession(db, telegramUserId);

  const { data: product } = await db.from("products").select("*, product_images(*)").eq("id", post.product_id).single();
  await regenerateAndSend(db, chatId, telegramUserId, lang, product as Product, post.style, post.id);
}

async function regenerateAndSend(
  db: SupabaseClient,
  chatId: number,
  telegramUserId: number,
  lang: Lang,
  product: Product,
  style: TelegramPostStyle,
  existingPostId?: string
) {
  await sendMessage(chatId, t(lang, "composer.generating"));
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
  const post = await generateTelegramPost(db, product, style, lang, appUrl, existingPostId);
  await sendPreview(chatId, lang, post);
}

async function sendPreview(chatId: number, lang: Lang, post: TelegramPost) {
  const buttons = [
    [{ text: t(lang, "composer.sendToChannelBtn"), callback_data: `post:send:${post.id}` }],
    [
      { text: t(lang, "composer.editBtn"), callback_data: `post:editmenu:${post.id}` },
      { text: t(lang, "composer.regenerateBtn"), callback_data: `post:regen:${post.id}` },
    ],
    [
      { text: t(lang, "composer.changeStyleBtn"), callback_data: `post:restyle:${post.id}` },
      { text: t(lang, "composer.cancelBtn"), callback_data: `post:cancel:${post.id}` },
    ],
  ];

  if (post.preview_image_url) {
    await sendPhoto(chatId, post.preview_image_url, { caption: post.caption, replyMarkup: inlineKeyboard(buttons) });
  } else {
    await sendMessage(chatId, post.caption, { replyMarkup: inlineKeyboard(buttons) });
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

  await sendMessage(chatId, t(lang, "composer.generating"));

  const product = await upsertManualProduct(db, {
    shopId: shop.id,
    name: draft.name,
    price: draft.price,
    oldPrice: draft.oldPrice ?? null,
    currency: "UZS",
    description: draft.description ?? null,
    category: null,
    sizes: draft.sizes ?? [],
    colors: draft.colors ?? [],
    deliveryInfo: draft.delivery ?? null,
    paymentInfo: null,
    brandName: null,
    sellerContact: draft.sellerContact ?? null,
    ctaText: null,
    imageUrls: draft.imageUrl ? [draft.imageUrl] : [],
    publish: false,
  });

  const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
  const fullProduct = { ...product, product_images: draft.imageUrl ? [{ id: "", product_id: product.id, image_url: draft.imageUrl, sort_order: 0, telegram_file_id: null }] : [] };
  const post = await generateTelegramPost(db, fullProduct, style, lang, appUrl);

  await setSession(db, telegramUserId, {
    state: "idle",
    data: { postDraft: { ...draft, productId: product.id, telegramPostId: post.id } },
  });

  await sendPreview(chatId, lang, post);
}

/** Regenerate / change-style / edit-menu / cancel / send callbacks, all keyed by telegramPostId in callback_data. */
export async function handlePostCallback(db: SupabaseClient, action: string, postId: string, chatId: number, telegramUserId: number, lang: Lang) {
  const { data: post } = await db.from("telegram_posts").select("*, shops!inner(user_id, telegram_owner_id)").eq("id", postId).maybeSingle();
  const owner = (post?.shops as unknown as { telegram_owner_id: number | null } | null)?.telegram_owner_id;
  if (!post || owner !== telegramUserId) {
    await sendMessage(chatId, t(lang, "productCard.notFound"));
    return;
  }

  if (action === "regen") {
    const { data: product } = await db.from("products").select("*, product_images(*)").eq("id", post.product_id).single();
    await regenerateAndSend(db, chatId, telegramUserId, lang, product as Product, post.style, post.id);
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
          { text: t(lang, "product.field.description"), callback_data: `post:ef:${postId}:d` },
          { text: t(lang, "product.field.delivery"), callback_data: `post:ef:${postId}:l` },
        ],
        [{ text: t(lang, "product.field.contact"), callback_data: `post:ef:${postId}:c` }],
      ]),
    });
    return;
  }

  if (action === "cancel") {
    await clearSession(db, telegramUserId);
    await sendMessage(chatId, t(lang, "menu.cancelled"));
    return;
  }

  if (action === "send") {
    const { data: channels } = await db
      .from("telegram_channels")
      .select("id, channel_title, channel_username")
      .eq("shop_id", post.shop_id)
      .eq("status", "active");

    if (!channels || channels.length === 0) {
      await sendMessage(chatId, t(lang, "composer.noChannel"));
      return;
    }

    if (channels.length === 1) {
      await doPublish(db, chatId, lang, postId, channels[0].id, channels[0].channel_username);
      return;
    }

    const session = await getSession(db, telegramUserId);
    await setSession(db, telegramUserId, { state: session.state, data: { ...session.data, postDraft: { ...session.data.postDraft, telegramPostId: postId } } });

    await sendMessage(chatId, t(lang, "composer.whichChannel"), {
      replyMarkup: inlineKeyboard(channels.map((c) => [{ text: c.channel_title || c.channel_username || "Channel", callback_data: `post:sendto:${c.id}` }])),
    });
  }
}

export async function handleSetStyleCallback(db: SupabaseClient, postId: string, style: TelegramPostStyle, chatId: number, telegramUserId: number, lang: Lang) {
  const { data: post } = await db.from("telegram_posts").select("*, shops!inner(telegram_owner_id)").eq("id", postId).maybeSingle();
  const owner = (post?.shops as unknown as { telegram_owner_id: number | null } | null)?.telegram_owner_id;
  if (!post || owner !== telegramUserId) return;

  const { data: product } = await db.from("products").select("*, product_images(*)").eq("id", post.product_id).single();
  await regenerateAndSend(db, chatId, telegramUserId, lang, product as Product, style, postId);
}

const EDIT_FIELD_CODES = {
  n: "name",
  p: "price",
  d: "description",
  l: "delivery",
  c: "contact",
} as const;

const EDIT_FIELD_PROMPTS = {
  name: "product.promptName",
  price: "product.promptPrice",
  description: "product.promptDescription",
  delivery: "product.promptDelivery",
  contact: "product.promptContact",
} as const;

export async function handleEditFieldCallback(db: SupabaseClient, postId: string, fieldCode: string, chatId: number, telegramUserId: number, lang: Lang) {
  const field = EDIT_FIELD_CODES[fieldCode as keyof typeof EDIT_FIELD_CODES] ?? "description";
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
  const { data: channel } = await db.from("telegram_channels").select("channel_username").eq("id", channelDbId).maybeSingle();
  await doPublish(db, chatId, lang, postId, channelDbId, channel?.channel_username ?? null);
}

async function doPublish(db: SupabaseClient, chatId: number, lang: Lang, postId: string, channelDbId: string, channelUsername: string | null | undefined) {
  await sendMessage(chatId, t(lang, "composer.publishing"));
  const result = await publishTelegramPost(db, postId, channelDbId);

  if (!result.ok) {
    await sendMessage(chatId, t(lang, "composer.publishFailed", result.error ?? "unknown error"));
    return;
  }

  const buttons = [];
  if (channelUsername && result.telegramMessageId) {
    buttons.push([{ text: t(lang, "composer.viewPostBtn"), url: `https://t.me/${channelUsername}/${result.telegramMessageId}` }]);
  }
  buttons.push([{ text: t(lang, "composer.createAnotherBtn"), callback_data: "post:createanother" }]);

  await sendMessage(chatId, t(lang, "composer.publishedSuccess"), { replyMarkup: inlineKeyboard(buttons) });
}
