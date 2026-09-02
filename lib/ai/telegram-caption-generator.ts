import { getResolvedAiConfig } from "./settings";
import { callTextAi, stripJsonFence } from "./text-client";
import { extractSellerFacts, sanitizeMarketingList, sanitizeMarketingText } from "./marketing-guardrails";
import type { TelegramPostStyle } from "@/types";
import type { Lang } from "@/lib/telegram/i18n";

export interface TelegramCaptionInput {
  productName: string;
  price: number | null;
  oldPrice: number | null;
  currency: string;
  description: string | null;
  colors: string[];
  sizes: string[];
  delivery: string | null;
  sellerContact: string | null;
  category: string | null;
  brandName: string | null;
  /** Short, vetted, general facts from lib/ai/product-research.ts — never invented. */
  researchedFacts: string[];
  selectedStyle: TelegramPostStyle;
  language: Lang;
}

/** What the model (or the mock) actually produces — the surrounding structure/emoji/separators are always code-controlled, never the model's. */
interface CaptionParts {
  headline: string;
  body: string;
  features: string[];
  cta: string;
  hashtags: string[];
}

export interface TelegramCaptionResult {
  headline: string;
  caption: string;
  hashtags: string[];
  style: TelegramPostStyle;
  provider: string;
}

const STYLE_FLAVOR: Record<
  TelegramPostStyle,
  { emoji: string; label: Record<Lang, string>; bullets: Record<Lang, string[]>; cta: Record<Lang, string>; maxFeatures: number }
> = {
  premium: {
    emoji: "🔥",
    label: { uz: "", ru: "", en: "" },
    bullets: {
      uz: ["Zamonaviy dizayn", "Kundalik foydalanish uchun qulay", "Sifatli ijro"],
      ru: ["Современный дизайн", "Удобно для повседневной носки", "Качественное исполнение"],
      en: ["Modern design", "Great for everyday use", "Quality build"],
    },
    cta: {
      uz: "🛍 Buyurtma berish uchun admin bilan bog'laning.",
      ru: "🛍 Свяжитесь с админом, чтобы оформить заказ.",
      en: "🛍 Message the admin to place your order.",
    },
    maxFeatures: 3,
  },
  minimal: {
    emoji: "🖤",
    label: { uz: "", ru: "", en: "" },
    bullets: { uz: [], ru: [], en: [] },
    cta: { uz: "Buyurtma uchun yozing.", ru: "Пишите для заказа.", en: "Message to order." },
    maxFeatures: 0,
  },
  fashion: {
    emoji: "👗",
    label: { uz: "", ru: "", en: "" },
    bullets: {
      uz: ["Trend dizayn", "Har qanday obrazga mos"],
      ru: ["Трендовый дизайн", "Подходит к любому образу"],
      en: ["On-trend design", "Pairs with any outfit"],
    },
    cta: {
      uz: "🛍 O'lchamingizni tanlang va buyurtma bering.",
      ru: "🛍 Выберите размер и оформите заказ.",
      en: "🛍 Pick your size and order now.",
    },
    maxFeatures: 2,
  },
  electronics: {
    emoji: "⚡",
    label: { uz: "", ru: "", en: "" },
    bullets: {
      uz: ["Ishonchli ishlash", "Kundalik foydalanish uchun"],
      ru: ["Надёжная работа", "Для ежедневного использования"],
      en: ["Reliable performance", "Built for daily use"],
    },
    cta: { uz: "🛍 Buyurtma uchun yozing.", ru: "🛍 Пишите для заказа.", en: "🛍 Message to order." },
    maxFeatures: 2,
  },
  urgent_sale: {
    emoji: "🔥",
    label: { uz: "CHEGIRMA", ru: "СКИДКА", en: "SALE" },
    bullets: {
      uz: ["Miqdor cheklangan", "Birinchi kelgan — birinchi oladi"],
      ru: ["Количество ограничено", "Первым пришёл — первым купил"],
      en: ["Limited stock", "First come, first served"],
    },
    cta: {
      uz: "🛍 Shoshiling — miqdor cheklangan!",
      ru: "🛍 Спешите — количество ограничено!",
      en: "🛍 Hurry — limited stock!",
    },
    maxFeatures: 2,
  },
  luxury: {
    emoji: "💎",
    label: { uz: "", ru: "", en: "" },
    bullets: {
      uz: ["Nafis dizayn", "Cheklangan miqdorda"],
      ru: ["Изысканный дизайн", "Ограниченная партия"],
      en: ["Refined design", "Limited quantity"],
    },
    cta: {
      uz: "🛍 Batafsil ma'lumot uchun admin bilan bog'laning.",
      ru: "🛍 Свяжитесь с админом для подробностей.",
      en: "🛍 Contact the admin for details.",
    },
    maxFeatures: 2,
  },
};

const LABELS: Record<
  Lang,
  { price: string; oldPrice: string; sizes: string; colors: string; delivery: string; deliveryYes: string; contact: string }
> = {
  uz: { price: "Narxi", oldPrice: "avvalgi narx", sizes: "Razmerlar", colors: "Rang", delivery: "Yetkazib berish", deliveryYes: "mavjud", contact: "Buyurtma uchun" },
  ru: { price: "Цена", oldPrice: "старая цена", sizes: "Размеры", colors: "Цвет", delivery: "Доставка", deliveryYes: "доступна", contact: "Заказ" },
  en: { price: "Price", oldPrice: "was", sizes: "Sizes", colors: "Color", delivery: "Delivery", deliveryYes: "available", contact: "Order" },
};

function formatPrice(price: number, currency: string): string {
  return `${price.toLocaleString("en-US")} ${currency}`;
}

function mockGuessFeatures(input: TelegramCaptionInput): string[] {
  const flavor = STYLE_FLAVOR[input.selectedStyle];
  const fromResearch = input.researchedFacts.slice(0, flavor.maxFeatures);
  if (fromResearch.length) return fromResearch;
  return flavor.bullets[input.language].slice(0, flavor.maxFeatures);
}

function mockParts(input: TelegramCaptionInput): CaptionParts {
  const flavor = STYLE_FLAVOR[input.selectedStyle];
  const title = `${flavor.emoji} ${input.productName.toUpperCase()}${flavor.label[input.language] ? " — " + flavor.label[input.language] : ""}`;

  const bodyPieces = [input.description, ...input.researchedFacts.slice(0, 1)].filter(Boolean);
  const body = bodyPieces.join(" ").trim();

  return {
    headline: title,
    body,
    features: mockGuessFeatures(input),
    cta: flavor.cta[input.language],
    hashtags: buildHashtags(input),
  };
}

function buildHashtags(input: TelegramCaptionInput): string[] {
  return [input.brandName, input.category, input.productName.split(/\s+/)[0]]
    .filter(Boolean)
    .map((t) => `#${String(t).replace(/[^a-zA-Z0-9']/g, "")}`)
    .filter((t) => t.length > 1)
    .slice(0, 4);
}

/**
 * Assembles the final, ready-to-post caption from validated parts. This is
 * the ONE place formatting/emoji/separators/section order are decided —
 * the model (or mock) only ever supplies the words, never the structure.
 */
function assembleCaption(parts: CaptionParts, input: TelegramCaptionInput): string {
  const L = LABELS[input.language];
  const lines: string[] = [];

  lines.push(parts.headline);
  lines.push("");

  if (parts.body) {
    lines.push(parts.body);
    lines.push("");
  }

  if (parts.features.length) {
    parts.features.forEach((f) => lines.push(`✨ ${f}`));
    lines.push("");
  }

  if (input.colors.length) lines.push(`🎨 ${L.colors}: ${input.colors.join(" / ")}`);
  if (input.sizes.length) lines.push(`📏 ${L.sizes}: ${input.sizes.join(" / ")}`);
  if (input.colors.length || input.sizes.length) lines.push("");

  if (input.price !== null) {
    // Plain text, no markdown strikethrough syntax — the caption is sent
    // with no parse_mode (see lib/telegram/post-composer.ts sendPreview())
    // so any entity markup here would show up as literal characters.
    const hasDiscount = input.oldPrice && input.oldPrice > input.price;
    lines.push(
      `💰 ${L.price}: ${formatPrice(input.price, input.currency)}${hasDiscount ? ` (${L.oldPrice}: ${formatPrice(input.oldPrice!, input.currency)})` : ""}`
    );
    lines.push("");
  }

  if (input.delivery) lines.push(`🚚 ${L.delivery}: ${L.deliveryYes}`);
  if (input.sellerContact) lines.push(`📩 ${L.contact}: ${input.sellerContact}`);
  if (input.delivery || input.sellerContact) lines.push("");

  lines.push("━━━━━━━━━━━━━━");
  lines.push(parts.cta);

  if (parts.hashtags.length) {
    lines.push("");
    lines.push(parts.hashtags.join(" "));
  }

  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

const SYSTEM_PROMPT = `You write the WORDS for a premium Telegram sales post — not the layout. A separate program assembles the final message; you only supply short pieces.

Return ONLY JSON of this exact shape:
{ "headline": string, "body": string, "features": string[], "cta": string, "hashtags": string[] }

- headline: short, punchy, product name mentioned, in the target language.
- body: 1-2 sentences of honest, appealing description. You may use the researched facts given to you, and the seller's own description, but say nothing else.
- features: short phrases (not full sentences), each a genuine selling point or spec grounded in what you were given. See "Extracting specs" below.
- cta: one short call-to-action sentence.
- hashtags: 2-4 short hashtags (no spaces), based on the product name/category/brand.

Extracting specs from the seller's description:
The seller's own description is often a raw, unstructured message — it may
just repeat the name/price/color/size/delivery/contact you already have
(ignore that part), but it may ALSO contain real technical specs typed as
a jumbled list (e.g. "video karta rtx 4050 monitor oled 4k protsessr amd
rayzn"). When it does, YOU must recognize and separate each distinct spec
yourself, and turn each into its own short, clearly labeled "features"
entry in the requested language — e.g. "Video karta: RTX 4050", "Ekran:
OLED 4K", "Protsessor: AMD Ryzen" — one spec per entry, never merged into
one run-on phrase. Use up to 6 features total when there are genuinely
that many distinct specs; use fewer when there aren't. Only label specs
that were actually mentioned — never invent a RAM/storage/CPU/etc. value
that wasn't given.

STRICT RULES:
- Never state or imply: stock/availability, authenticity ("original"/"genuine"), warranty, free delivery, discount, exact technical specs, or country of manufacture — unless that exact fact was given to you (by the seller or the researched facts).
- Never invent a price, size, or color beyond what was given.
- Write in the requested language exactly.
- No emoji in your output — the assembler adds them. No markdown. Output valid JSON only.`;

function coerceParts(raw: unknown, fallback: CaptionParts): CaptionParts {
  if (!raw || typeof raw !== "object") return fallback;
  const r = raw as Record<string, unknown>;
  return {
    headline: typeof r.headline === "string" && r.headline ? r.headline : fallback.headline,
    body: typeof r.body === "string" ? r.body : fallback.body,
    // Up to 6 — a product with several genuine specs (RAM, CPU, GPU,
    // screen...) needs more room than a plain feature-less item does.
    features: Array.isArray(r.features) ? r.features.filter((f) => typeof f === "string").slice(0, 6) : fallback.features,
    cta: typeof r.cta === "string" && r.cta ? r.cta : fallback.cta,
    hashtags: Array.isArray(r.hashtags) ? r.hashtags.filter((h) => typeof h === "string") : fallback.hashtags,
  };
}

export async function generateTelegramCaption(input: TelegramCaptionInput): Promise<TelegramCaptionResult> {
  const config = await getResolvedAiConfig();
  const fallbackParts = mockParts(input);

  let parts = fallbackParts;
  let provider = "mock";

  if (config.textProvider !== "mock") {
    const userPrompt = JSON.stringify({ ...input, researchedFacts: input.researchedFacts });
    const raw = await callTextAi(config, SYSTEM_PROMPT, userPrompt);
    if (raw) {
      try {
        parts = coerceParts(JSON.parse(stripJsonFence(raw)), fallbackParts);
        provider = config.textProvider;
        console.log(`[gemini] caption generated (provider=${provider})`);
      } catch {
        parts = fallbackParts;
        console.warn("[gemini] caption response was not valid JSON, using template fallback");
      }
    } else {
      console.warn("[gemini] caption call failed, using template fallback");
    }
  }

  // Guardrail: strip any unverified claim regardless of where the words
  // came from (model or template) before assembling the final message.
  const facts = extractSellerFacts([input.description, input.delivery, ...input.researchedFacts]);
  const bodyResult = sanitizeMarketingText(parts.body, facts);
  const featuresResult = sanitizeMarketingList(parts.features, facts);
  const hashtagsResult = sanitizeMarketingList(parts.hashtags, facts);

  const cleanParts: CaptionParts = {
    headline: parts.headline,
    body: bodyResult.text,
    features: featuresResult.items,
    cta: parts.cta,
    hashtags: hashtagsResult.items.length ? hashtagsResult.items : buildHashtags(input),
  };

  return {
    headline: cleanParts.headline,
    caption: assembleCaption(cleanParts, input),
    hashtags: cleanParts.hashtags,
    style: input.selectedStyle,
    provider,
  };
}
