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

interface FieldIcons {
  colors: string;
  sizes: string;
  price: string;
  delivery: string;
  contact: string;
  /** Bullet used for each `features` line (extracted specs / selling points). */
  feature: string;
}

const DEFAULT_ICONS: FieldIcons = { colors: "🎨", sizes: "📏", price: "💰", delivery: "🚚", contact: "📩", feature: "✨" };

// Modeled on real seller channels the user pointed at — the icon SET is
// adapted per category (this is deliberately a style upgrade, not a literal
// copy: unverifiable claims from those references, e.g. "Garantiya - 1 Yil"
// / "Uz IMEIdan o'tgan" shown unconditionally, are NOT hardcoded here — a
// spec only ever appears in `features` when the seller actually said it,
// per the system prompt's "Extracting specs" section below). Only the icon
// choice changes per category; fields, values, and guardrails are identical
// everywhere else (see assembleCaption).
const CATEGORY_ICON_OVERRIDES: Partial<Record<string, Partial<FieldIcons>>> = {
  // "Koombo style" — 🏷 price w/ kargo note, 🚩 order lead time, ✂️ sizes, ☑️ admin.
  clothing: { price: "🏷", sizes: "✂️", delivery: "🚩", contact: "☑️" },
  // Real Uzbek phone-resale channels ("APPLE TELEFON NASIYA" etc.) list
  // per-unit condition as a ✅ checklist and lead with a 💲/💰-style price —
  // reused here as the ICON style only; each ✅ line still only appears when
  // the seller actually gave that spec (storage/condition/battery/etc.).
  smartphone: { price: "💲", feature: "✅" },
};

function getIcons(category: string | null): FieldIcons {
  const override = category ? CATEGORY_ICON_OVERRIDES[category] : undefined;
  return { ...DEFAULT_ICONS, ...override };
}

function formatPrice(price: number, currency: string): string {
  return `${price.toLocaleString("en-US")} ${currency}`;
}

// Product-aware copy for the no-AI/AI-failed fallback path — a bare style
// (premium/minimal/...) says nothing about what the product actually IS, so
// "Zamonaviy dizayn" got reused for shoes, phones, and dresses alike. These
// give the SAME fallback path a category-specific angle (section 6/7 of the
// spec: phones talk premium/everyday-image, shoes talk comfort/outfits,
// clothing talks style/comfort, etc.) — used in preference to the generic
// style bullets/intro whenever the category is known.
const CATEGORY_COPY: Partial<Record<string, { bullets: Record<Lang, string[]>; intro: Record<Lang, string> }>> = {
  smartphone: {
    bullets: {
      uz: ["Premium dizayn", "Zamonaviy va qulay foydalanish", "Imidjga mos tanlov"],
      ru: ["Премиальный дизайн", "Современное и удобное использование", "Стильный выбор для имиджа"],
      en: ["Premium design", "Modern, everyday-friendly experience", "A stylish, image-boosting choice"],
    },
    intro: {
      uz: "Premium ko'rinishi va zamonaviy uslubi bilan ajralib turadigan model.",
      ru: "Модель, выделяющаяся премиальным видом и современным стилем.",
      en: "A model that stands out with its premium look and modern style.",
    },
  },
  footwear: {
    bullets: {
      uz: ["Yengil va qulay", "Kundalik kiyish uchun mos", "Outfitlarga oson mos tushadi"],
      ru: ["Лёгкие и удобные", "Подходят для повседневной носки", "Легко сочетаются с образами"],
      en: ["Light and comfortable", "Great for everyday wear", "Easy to match with outfits"],
    },
    intro: {
      uz: "Kunlik yurish uchun qulay, zamonaviy outfitlarga oson mos tushadigan model.",
      ru: "Модель, удобная для повседневной носки и легко сочетающаяся с современными образами.",
      en: "A model that's comfortable for everyday wear and pairs easily with modern outfits.",
    },
  },
  clothing: {
    bullets: {
      uz: ["Qulay va zamonaviy", "Kundalik va elegant kiyinish uchun", "Istalgan obrazga mos"],
      ru: ["Удобно и современно", "Для повседневного и элегантного стиля", "Подходит к любому образу"],
      en: ["Comfortable and modern", "Great for daily or elegant wear", "Pairs with any look"],
    },
    intro: {
      uz: "Kundalik va elegant kiyinish uchun mos, zamonaviy uslubdagi model.",
      ru: "Модель в современном стиле, подходящая для повседневной и элегантной носки.",
      en: "A modern-style piece suited for both daily and elegant wear.",
    },
  },
  electronics: {
    bullets: {
      uz: ["Ishonchli ishlash", "Kundalik foydalanish uchun qulay", "Zamonaviy dizayn"],
      ru: ["Надёжная работа", "Удобно для ежедневного использования", "Современный дизайн"],
      en: ["Reliable performance", "Convenient for daily use", "Modern design"],
    },
    intro: {
      uz: "Kundalik foydalanish uchun qulay va ishonchli, zamonaviy qurilma.",
      ru: "Современное устройство, удобное и надёжное для повседневного использования.",
      en: "A modern device that's convenient and reliable for everyday use.",
    },
  },
  accessory: {
    bullets: {
      uz: ["Amaliy va qulay", "Har kuni foydalanish uchun mos", "Uslubga qo'shimcha urg'u beradi"],
      ru: ["Практично и удобно", "Подходит для ежедневного использования", "Добавляет акцент стилю"],
      en: ["Practical and convenient", "Great for everyday use", "Adds a stylish accent"],
    },
    intro: {
      uz: "Kundalik foydalanish uchun qulay, uslubga alohida urg'u beradigan aksessuar.",
      ru: "Аксессуар, удобный для ежедневного использования и подчёркивающий стиль.",
      en: "An accessory that's convenient for daily use and adds a nice touch of style.",
    },
  },
  beauty: {
    bullets: {
      uz: ["Kundalik parvarish uchun qulay", "Yoqimli tekstura", "Foydalanishga oson"],
      ru: ["Удобно для ежедневного ухода", "Приятная текстура", "Легко в использовании"],
      en: ["Great for everyday care", "Pleasant texture", "Easy to use"],
    },
    intro: {
      uz: "Kundalik parvarish uchun qulay, yoqimli va foydalanishga oson vosita.",
      ru: "Средство, удобное для ежедневного ухода и приятное в использовании.",
      en: "A product that's easy and pleasant to use as part of your daily routine.",
    },
  },
  home: {
    bullets: {
      uz: ["Uy uchun qulay", "Zamonaviy ko'rinish", "Amaliy foydalanish"],
      ru: ["Удобно для дома", "Современный вид", "Практично в использовании"],
      en: ["Great for the home", "Modern look", "Practical to use"],
    },
    intro: {
      uz: "Uyingizga zamonaviy ko'rinish va qulaylik qo'shadigan variant.",
      ru: "Вариант, который добавит вашему дому современный вид и удобство.",
      en: "A piece that adds a modern look and everyday convenience to your home.",
    },
  },
};

function mockGuessFeatures(input: TelegramCaptionInput): string[] {
  const flavor = STYLE_FLAVOR[input.selectedStyle];
  // maxFeatures is deliberately 0 for "minimal" — keep that as a real zero,
  // never falsy-coalesce it up to some other count.
  const fromResearch = input.researchedFacts.slice(0, flavor.maxFeatures);
  if (fromResearch.length) return fromResearch;
  const categoryCopy = input.category ? CATEGORY_COPY[input.category] : undefined;
  const bullets = categoryCopy?.bullets[input.language] ?? flavor.bullets[input.language];
  return bullets.slice(0, flavor.maxFeatures);
}

// The seller's raw free-text description often just repeats what's already
// been captured as structured fields (name/price/color/size/delivery/
// contact) — dumping it verbatim into the caption body produces exactly the
// "nomi iphone 17 pro max, narxi 20 million..." look this generator exists
// to avoid. The mock/fallback path (no AI configured, or the AI call
// failed) can't ask an LLM to rewrite it, so instead of omitting the body
// entirely it uses a short, product-aware intro line (see CATEGORY_COPY) —
// a real sales sentence, not a copy-pasted messy one, and not generic
// boilerplate that reads the same for every product.
function mockParts(input: TelegramCaptionInput): CaptionParts {
  const flavor = STYLE_FLAVOR[input.selectedStyle];
  // input.productName is already a clean, normalized title (see
  // lib/ai/product-normalize.ts) — never re-cased/upper-cased here, so
  // "Apple iPhone 17 Pro Max" stays exactly that, not "APPLE IPHONE...".
  const title = `${flavor.emoji} ${input.productName}${flavor.label[input.language] ? " — " + flavor.label[input.language] : ""}`;

  const categoryCopy = input.category ? CATEGORY_COPY[input.category] : undefined;
  const body = input.researchedFacts[0] || categoryCopy?.intro[input.language] || "";

  return {
    headline: title,
    body,
    features: mockGuessFeatures(input),
    cta: flavor.cta[input.language],
    hashtags: buildHashtags(input),
  };
}

function buildHashtags(input: TelegramCaptionInput): string[] {
  const tags = [input.brandName, input.category, input.productName.split(/\s+/)[0]]
    .filter(Boolean)
    .map((t) => `#${String(t).replace(/[^a-zA-Z0-9']/g, "")}`)
    .filter((t) => t.length > 1);
  // brandName and the product name's first word are very often the same
  // ("Apple iPhone..." / "Nike Air Max...") — dedupe case-insensitively so
  // the same hashtag never appears twice.
  const seen = new Set<string>();
  const deduped = tags.filter((t) => {
    const key = t.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return deduped.slice(0, 4);
}

/**
 * Assembles the final, ready-to-post caption from validated parts. This is
 * the ONE place formatting/emoji/separators/section order are decided —
 * the model (or mock) only ever supplies the words, never the structure.
 */
function assembleCaption(parts: CaptionParts, input: TelegramCaptionInput): string {
  const L = LABELS[input.language];
  const icons = getIcons(input.category);
  const lines: string[] = [];

  lines.push(parts.headline);
  lines.push("");

  if (parts.body) {
    lines.push(parts.body);
    lines.push("");
  }

  if (parts.features.length) {
    parts.features.forEach((f) => lines.push(`${icons.feature} ${f}`));
    lines.push("");
  }

  if (input.colors.length) lines.push(`${icons.colors} ${L.colors}: ${input.colors.join(" / ")}`);
  if (input.sizes.length) lines.push(`${icons.sizes} ${L.sizes}: ${input.sizes.join(" / ")}`);
  if (input.colors.length || input.sizes.length) lines.push("");

  if (input.price !== null) {
    // Plain text, no markdown strikethrough syntax — the caption is sent
    // with no parse_mode (see lib/telegram/post-composer.ts sendPreview())
    // so any entity markup here would show up as literal characters.
    const hasDiscount = input.oldPrice && input.oldPrice > input.price;
    lines.push(
      `${icons.price} ${L.price}: ${formatPrice(input.price, input.currency)}${hasDiscount ? ` (${L.oldPrice}: ${formatPrice(input.oldPrice!, input.currency)})` : ""}`
    );
    lines.push("");
  }

  if (input.delivery) lines.push(`${icons.delivery} ${L.delivery}: ${L.deliveryYes}`);
  if (input.sellerContact) lines.push(`${icons.contact} ${L.contact}: ${input.sellerContact}`);
  if (input.delivery || input.sellerContact) lines.push("");

  lines.push("━━━━━━━━━━━━━━");
  lines.push(parts.cta);

  if (parts.hashtags.length) {
    lines.push("");
    lines.push(parts.hashtags.join(" "));
  }

  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

const SYSTEM_PROMPT = `You write the WORDS for a premium Telegram sales post — not the layout. A separate program assembles the final message; you only supply short pieces. Your job is to make a channel subscriber actually want to buy this, using only real, given information — never hype that isn't backed by anything.

You act as a smart product marketing assistant, not a transcription tool: "productName" you're given is ALREADY a cleaned, normalized product title (e.g. "Apple iPhone 17 Pro Max", or just "Apple iPhone" when the seller didn't name an exact model — never invent a more specific model than what's given). Use it exactly as given in the headline — never re-derive a name from the raw description, never shout it in caps, never prepend leftover words like "nomi"/"model".

Return ONLY JSON of this exact shape:
{ "headline": string, "body": string, "features": string[], "cta": string, "hashtags": string[] }

- headline: short, punchy, uses productName exactly as given, in the target language.
- body: 1-2 SHORT natural sentences of honest, appealing, product-specific description — a rewrite in your own words, never a copy of the seller's raw phrasing, and never generic filler that could apply to any product. Follow the category playbook below for angle/tone. You may draw on the researched facts and the seller's own description for content, but say nothing they didn't support.
- features: short phrases (not full sentences), each a genuine selling point or spec grounded in what you were given. See "Extracting specs" below.
- cta: one short call-to-action sentence.
- hashtags: 2-4 short hashtags (no spaces), based on the product name/category/brand.

Category playbook (match "category" to pick the angle — write like a seller who actually knows this kind of product, not the same tone for everything):
- smartphone/electronics: premium design, modern/everyday-friendly feel, image appeal, daily convenience. Clean, minimal, modern-tech tone — no fashion language. Never invent specs (RAM/storage/battery/chip) beyond what's given.
- footwear: comfort, everyday wear, sporty/lifestyle fit, how easily it matches outfits.
- clothing: style, comfort, how it looks, daily or elegant use.
- accessory: practicality, everyday convenience, the style accent it adds.
- beauty/home/other: plain, tasteful, benefit-focused language fitting the item.

DO NOT REPEAT INFORMATION — this is a strict rule, not a suggestion:
The assembler ALREADY shows color, size, price, delivery, and the contact handle on their own dedicated lines, separately from your text. NEVER mention the price/currency, a specific color name, a size/size range, delivery availability, or the contact handle anywhere in headline/body/features/cta — doing so creates a duplicate line in the final post. Write about the product's appeal and benefits instead; the facts/figures are handled elsewhere.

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

For a used/resale smartphone specifically, real Uzbek phone-market sellers
commonly state per-unit condition details like these (again: extract ONLY
the ones the seller actually typed, each as its own feature line — never
add one that wasn't given, especially "garantiya"/warranty and "holati"/
condition claims, which are exactly the kind of thing that must never be
assumed): xotira/storage (e.g. "Xotira: 128 GB"), holati/condition (e.g.
"Holati: Ideal"), batareya quvvati/battery health (e.g. "Batareya: 92%"),
karobka/hujjat mavjudligi (e.g. "Karobka va hujjat: bor"), kafolat/warranty
duration if the seller states one, and tarmoq holati (e.g. "O'zbekiston
tarmog'iga ochilgan").

STRICT RULES:
- Never state or imply: stock/availability, authenticity ("original"/"genuine"), warranty, free delivery, discount, exact technical specs, or country of manufacture — unless that exact fact was given to you (by the seller or the researched facts).
- Never invent a price, size, or color beyond what was given.
- Write in the requested language exactly.
- No emoji in your output — the assembler adds them. No markdown. Output valid JSON only.`;

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * The final dedup/formatting layer (spec: "Create a final formatting layer
 * that deduplicates all product attributes before generating the final
 * Telegram caption"). The system prompt above already asks the model to
 * never restate price/color/size/delivery/contact — this is the safety net
 * for when it does anyway (or the mock fallback's researched-fact body
 * happens to mention one): any sentence/phrase that leaks one of those
 * already-shown-elsewhere facts is dropped, since assembleCaption() below
 * is about to print the real, structured line for it anyway.
 */
function buildLeakPatterns(input: TelegramCaptionInput): RegExp[] {
  const patterns: RegExp[] = [];
  if (input.price !== null) {
    // A price mention in prose looks like a 3+ digit number, a currency
    // word/code, or a magnitude word ("million"/"ming") — any of these is
    // the price being restated, since the real number is shown on its own
    // line right after.
    patterns.push(/\d{3,}|\buzs\b|\busd\b|\beur\b|\brub\b|so'?m\b|сум\b|руб\b|\bmillion\b|\bmln\b|млн\b|\bming\b/i);
  }
  for (const c of input.colors) {
    if (c) patterns.push(new RegExp(`\\b${escapeRegExp(c)}\\b`, "i"));
  }
  for (const sz of input.sizes) {
    if (sz) patterns.push(new RegExp(`\\b${escapeRegExp(sz)}\\b`, "i"));
  }
  if (input.delivery) {
    patterns.push(/dostavka|dastavka|yetkazib\s*berish|delivery|достав/i);
  }
  return patterns;
}

function dropLeakingSentences(text: string, patterns: RegExp[]): string {
  if (!text || patterns.length === 0) return text;
  const sentences = text
    .split(/(?<=[.!?…])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (sentences.length === 0) return text;
  const kept = sentences.filter((s) => !patterns.some((p) => p.test(s)));
  return kept.join(" ").trim();
}

function dedupeAgainstStructuredFields(parts: CaptionParts, input: TelegramCaptionInput): CaptionParts {
  const patterns = buildLeakPatterns(input);
  const contactPattern = input.sellerContact ? [new RegExp(escapeRegExp(input.sellerContact), "i"), /@[a-zA-Z0-9_]{4,32}/] : [];

  return {
    ...parts,
    body: dropLeakingSentences(parts.body, [...patterns, ...contactPattern]),
    features: parts.features.filter((f) => ![...patterns, ...contactPattern].some((p) => p.test(f))),
    // cta is a short instruction to order ("message the admin") — generic
    // ordering language is fine and expected there; it's only filtered
    // against the actual contact handle, which is already printed on its
    // own line right above the CTA.
    cta: contactPattern.length ? dropLeakingSentences(parts.cta, contactPattern) || STYLE_FLAVOR[input.selectedStyle].cta[input.language] : parts.cta,
  };
}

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

  const guardedParts: CaptionParts = {
    headline: parts.headline,
    body: bodyResult.text,
    features: featuresResult.items,
    cta: parts.cta,
    hashtags: hashtagsResult.items.length ? hashtagsResult.items : buildHashtags(input),
  };

  // Final formatting layer: drop any body sentence/feature that restates a
  // fact assembleCaption() is about to print on its own dedicated line
  // (color/size/price/delivery/contact) — see dedupeAgainstStructuredFields.
  const cleanParts = dedupeAgainstStructuredFields(guardedParts, input);

  return {
    headline: cleanParts.headline,
    caption: assembleCaption(cleanParts, input),
    hashtags: cleanParts.hashtags,
    style: input.selectedStyle,
    provider,
  };
}
