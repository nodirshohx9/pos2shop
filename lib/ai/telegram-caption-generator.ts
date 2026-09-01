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
  sizes: string[];
  colors: string[];
  delivery: string | null;
  sellerContact: string | null;
  category: string | null;
  brandName: string | null;
  selectedStyle: TelegramPostStyle;
  language: Lang;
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
  { emoji: string; label: Record<Lang, string>; bullets: Record<Lang, string[]> }
> = {
  premium: {
    emoji: "🔥",
    label: { uz: "YANGI MODEL", ru: "НОВИНКА", en: "NEW ARRIVAL" },
    bullets: {
      uz: ["Zamonaviy dizayn", "Kundalik foydalanish uchun qulay", "Chegirmalar cheklangan vaqtga"],
      ru: ["Современный дизайн", "Удобно для повседневной носки", "Ограниченное предложение"],
      en: ["Modern design", "Great for everyday use", "Limited-time offer"],
    },
  },
  minimal: {
    emoji: "🖤",
    label: { uz: "", ru: "", en: "" },
    bullets: { uz: [], ru: [], en: [] },
  },
  fashion: {
    emoji: "👗",
    label: { uz: "YANGI KOLLEKSIYA", ru: "НОВАЯ КОЛЛЕКЦИЯ", en: "NEW COLLECTION" },
    bullets: {
      uz: ["Trend dizayn", "Har qanday obrazga mos", "Sifatli tikuv"],
      ru: ["Трендовый дизайн", "Подходит к любому образу", "Качественный пошив"],
      en: ["On-trend design", "Pairs with any outfit", "Quality finish"],
    },
  },
  electronics: {
    emoji: "⚡",
    label: { uz: "TEXNIKA YANGILIGI", ru: "НОВИНКА ТЕХНИКИ", en: "TECH DROP" },
    bullets: {
      uz: ["Ishonchli ishlash", "Zamonaviy funksiyalar", "Kundalik foydalanish uchun"],
      ru: ["Надёжная работа", "Современные функции", "Для ежедневного использования"],
      en: ["Reliable performance", "Modern features", "Built for daily use"],
    },
  },
  urgent_sale: {
    emoji: "🔥",
    label: { uz: "FAQAT BUGUN — CHEGIRMA", ru: "ТОЛЬКО СЕГОДНЯ — СКИДКА", en: "TODAY ONLY — SALE" },
    bullets: {
      uz: ["Miqdor cheklangan", "Birinchi kelgan — birinchi oladi", "Narx faqat shu kunga"],
      ru: ["Количество ограничено", "Первым пришёл — первым купил", "Цена только сегодня"],
      en: ["Limited stock", "First come, first served", "Price valid today only"],
    },
  },
  luxury: {
    emoji: "💎",
    label: { uz: "EKSKLYUZIV TAKLIF", ru: "ЭКСКЛЮЗИВНОЕ ПРЕДЛОЖЕНИЕ", en: "EXCLUSIVE OFFER" },
    bullets: {
      uz: ["Nafis dizayn", "Cheklangan miqdorda", "Yuqori did egalari uchun"],
      ru: ["Изысканный дизайн", "Ограниченная партия", "Для тех, кто ценит стиль"],
      en: ["Refined design", "Limited quantity", "For those who value style"],
    },
  },
};

const LABELS: Record<Lang, { price: string; sizes: string; colors: string; order: string; footer: string }> = {
  uz: { price: "Narxi", sizes: "Razmerlar", colors: "Ranglar", order: "Buyurtma", footer: "🛍 Buyurtma berish uchun yozing" },
  ru: { price: "Цена", sizes: "Размеры", colors: "Цвета", order: "Заказ", footer: "🛍 Пишите, чтобы заказать" },
  en: { price: "Price", sizes: "Sizes", colors: "Colors", order: "Order", footer: "🛍 Message us to order" },
};

function formatPrice(price: number, currency: string): string {
  return `${price.toLocaleString("en-US")} ${currency}`;
}

function mockCaption(input: TelegramCaptionInput): TelegramCaptionResult {
  const flavor = STYLE_FLAVOR[input.selectedStyle];
  const L = LABELS[input.language];
  const lines: string[] = [];

  const title = `${flavor.emoji} ${input.productName.toUpperCase()}`;
  lines.push(flavor.label[input.language] ? `${title} — ${flavor.label[input.language]}` : title);
  lines.push("");

  if (input.description) lines.push(input.description.trim());

  if (input.sizes.length) lines.push(`📏 ${L.sizes}: ${input.sizes.join(" / ")}`);
  if (input.colors.length) lines.push(`🎨 ${L.colors}: ${input.colors.join(" / ")}`);

  lines.push("");
  if (input.price !== null) {
    const hasDiscount = input.oldPrice && input.oldPrice > input.price;
    lines.push(`💰 ${L.price}: ${formatPrice(input.price, input.currency)}${hasDiscount ? ` ~~${formatPrice(input.oldPrice!, input.currency)}~~` : ""}`);
  }

  if (input.delivery) {
    lines.push("");
    lines.push(`🚚 ${input.delivery}`);
  }

  const bullets = flavor.bullets[input.language];
  if (bullets.length) {
    lines.push("");
    bullets.forEach((b) => lines.push(`✨ ${b}`));
  }

  if (input.sellerContact) {
    lines.push("");
    lines.push(`📩 ${L.order}:`);
    lines.push(input.sellerContact);
  }

  lines.push("");
  lines.push("────────────");
  lines.push(L.footer);

  const hashtags = [input.category, input.brandName, input.productName.split(/\s+/)[0]]
    .filter(Boolean)
    .map((t) => `#${String(t).replace(/[^a-zA-Z0-9']/g, "")}`)
    .filter((t) => t.length > 1);

  return {
    headline: title,
    caption: lines.join("\n").replace(/\n{3,}/g, "\n\n").trim(),
    hashtags,
    style: input.selectedStyle,
    provider: "mock",
  };
}

const SYSTEM_PROMPT = `You write short, premium-feeling Telegram sales-channel posts for a seller in Uzbekistan. Tasteful emoji, never spammy.

Return ONLY JSON of this exact shape:
{ "headline": string, "caption": string, "hashtags": string[], "style": string }

STRICT RULES:
- Never invent facts (price, size, color, delivery, warranty, authenticity, material) beyond what's given.
- Write in the requested language exactly.
- caption should be ready to post as-is (multi-line, uses \\n).
- Keep it tasteful — a handful of well-placed emoji, not a wall of them.
- Output valid JSON only, no markdown fences.`;

function coerceResult(raw: unknown, fallback: TelegramCaptionResult): TelegramCaptionResult {
  if (!raw || typeof raw !== "object") return fallback;
  const r = raw as Record<string, unknown>;
  return {
    headline: typeof r.headline === "string" && r.headline ? r.headline : fallback.headline,
    caption: typeof r.caption === "string" && r.caption ? r.caption : fallback.caption,
    hashtags: Array.isArray(r.hashtags) ? r.hashtags.filter((h) => typeof h === "string") : fallback.hashtags,
    style: fallback.style,
    provider: fallback.provider,
  };
}

export async function generateTelegramCaption(input: TelegramCaptionInput): Promise<TelegramCaptionResult> {
  const config = await getResolvedAiConfig();
  const fallback = mockCaption(input);

  let result = fallback;
  if (config.textProvider !== "mock") {
    const raw = await callTextAi(config, SYSTEM_PROMPT, JSON.stringify(input));
    if (raw) {
      try {
        result = { ...coerceResult(JSON.parse(stripJsonFence(raw)), fallback), provider: config.textProvider };
      } catch {
        result = fallback;
      }
    }
  }

  const facts = extractSellerFacts([input.description, input.delivery]);
  const caption = sanitizeMarketingText(result.caption, facts);
  const hashtags = sanitizeMarketingList(result.hashtags, facts);

  return { ...result, caption: caption.text || fallback.caption, hashtags: hashtags.items };
}
