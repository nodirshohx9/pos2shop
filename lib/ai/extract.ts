import { EMPTY_PARSED_PRODUCT, type ParsedProduct } from "./types";

/**
 * Deterministic, regex/heuristic based extraction of structured product data
 * from a raw Telegram caption. This is used as:
 *   1. The full parser when no AI provider is configured (mock mode).
 *   2. A ground-truth cross-check that AI output is sanitized against, so an
 *      LLM can never invent a price/size/delivery promise that isn't
 *      actually present in the source text (see sanitizeAgainstSource below).
 *
 * Captions are typically Uzbek/Russian/English mixed, e.g.:
 *   "Nike Air Max\n750 000 so'm\n40-44 razmer\nToshkent bo'ylab dostavka bor\nBuyurtma uchun @sellername"
 */

const DELIVERY_KEYWORDS = [
  "dostavka",
  "dastavka", // common colloquial spelling ("a" instead of "o")
  "yetkazib berish",
  "yetkazib beramiz",
  "достав",
  "delivery",
  "shipping",
];

// A delivery keyword being present doesn't mean delivery IS available —
// "dastavka yo'q" ("no delivery") must never be reported as available.
const DELIVERY_NEGATION_WORDS = ["yo'q", "yoq", "yo`q", "mavjud emas", "bermaymiz", "qilmaymiz", "нет", "не достав"];
function isDeliveryNegated(window: string): boolean {
  const lower = window.toLowerCase();
  return DELIVERY_NEGATION_WORDS.some((w) => lower.includes(w));
}

const CURRENCY_PATTERNS: Array<{ regex: RegExp; currency: string }> = [
  { regex: /\bso'?m\b|\bсум\b|\buzs\b/i, currency: "UZS" },
  { regex: /\$|\busd\b/i, currency: "USD" },
  { regex: /\bруб\b|\brub\b/i, currency: "RUB" },
  { regex: /\beur\b|€/i, currency: "EUR" },
];

function normalizeNumber(raw: string): number | null {
  // "750 000", "750,000", "750.000" (thousand separators), "750000"
  const cleaned = raw.replace(/[^\d]/g, "");
  if (!cleaned) return null;
  const value = parseInt(cleaned, 10);
  return Number.isFinite(value) ? value : null;
}

function extractPrices(text: string): { price: number | null; oldPrice: number | null; currency: string | null } {
  let currency: string | null = null;
  for (const { regex, currency: cur } of CURRENCY_PATTERNS) {
    if (regex.test(text)) {
      currency = cur;
      break;
    }
  }

  // "ming" (thousand in Uzbek) shorthand, e.g. "750 ming"
  const mingMatch = text.match(/(\d[\d\s]{0,10})\s*ming/i);
  // "million"/"mln"/"млн" shorthand, e.g. "20 million", "1.5 mln" — a seller
  // writing "narxi 20 million" must produce 20 000 000, not a bare "20".
  const millionMatch = text.match(/(\d[\d\s.,]{0,10})\s*(?:million|mln|млн)/i);

  // Numbers with 3+ digits, optionally grouped with spaces/commas/dots,
  // e.g. 750000 / 750 000 / 750,000
  const priceMatches = [...text.matchAll(/\b\d{1,3}(?:[ .,]\d{3})+\b|\b\d{4,9}\b/g)].map((m) => m[0]);

  const numbers = priceMatches
    .map(normalizeNumber)
    .filter((n): n is number => n !== null && n >= 1000); // ignore small numbers (sizes, phone fragments)

  if (mingMatch) {
    const base = normalizeNumber(mingMatch[1]);
    if (base !== null) numbers.unshift(base * 1000);
  }
  if (millionMatch) {
    const base = normalizeNumber(millionMatch[1]);
    if (base !== null) numbers.unshift(base * 1_000_000);
  }

  if (numbers.length === 0) {
    return { price: null, oldPrice: null, currency };
  }

  // Look for an explicit "old price" / discount marker (strikethrough emoji,
  // "was", "chegirma" context is ambiguous from plain text alone — we only
  // treat a second distinct number as an old price when the text clearly
  // marks one of them, otherwise we only trust a single price to avoid
  // guessing which is current vs. old).
  const hasDiscountMarker = /chegirma|скидка|discount|was\b|edi\b/i.test(text);
  if (numbers.length >= 2 && hasDiscountMarker) {
    const [a, b] = numbers;
    return { price: Math.min(a, b), oldPrice: Math.max(a, b), currency };
  }

  return { price: numbers[0], oldPrice: null, currency };
}

function extractSizes(text: string): string[] {
  const sizes = new Set<string>();

  // Range like "40-44" or "40—44"
  const rangeMatch = text.match(/\b(\d{2})\s*[-—]\s*(\d{2})\b/);
  if (rangeMatch) {
    const start = parseInt(rangeMatch[1], 10);
    const end = parseInt(rangeMatch[2], 10);
    if (end > start && end - start <= 15 && start >= 15 && end <= 60) {
      for (let s = start; s <= end; s++) sizes.add(String(s));
    }
  }

  // Only scan a "size context" window so we don't slurp up price digits.
  const sizeContext = text.match(/(razmer|размер|size)[^\n]{0,40}/gi) ?? [];
  for (const chunk of sizeContext) {
    const nums = chunk.match(/\b\d{2}\b/g) ?? [];
    nums.forEach((n) => {
      const v = parseInt(n, 10);
      if (v >= 15 && v <= 60) sizes.add(n);
    });
  }

  // Letter sizes: S, M, L, XL, XXL
  const letterSizes = text.match(/\b(XXL|XL|L|M|S|XS)\b/g) ?? [];
  letterSizes.forEach((s) => sizes.add(s.toUpperCase()));

  return Array.from(sizes);
}

const COLOR_WORDS: Record<string, string> = {
  qora: "Qora",
  black: "Black",
  oq: "Oq",
  white: "White",
  qizil: "Qizil",
  red: "Red",
  kok: "Ko'k",
  "ko'k": "Ko'k",
  blue: "Blue",
  yashil: "Yashil",
  green: "Green",
  sariq: "Sariq",
  yellow: "Yellow",
  kulrang: "Kulrang",
  gray: "Gray",
  grey: "Gray",
  jigarrang: "Jigarrang",
  brown: "Brown",
  pushti: "Pushti",
  pink: "Pink",
};

function extractColors(text: string): string[] {
  const lower = text.toLowerCase();
  const found = new Set<string>();
  for (const [key, label] of Object.entries(COLOR_WORDS)) {
    const re = new RegExp(`\\b${key}\\b`, "i");
    if (re.test(lower)) found.add(label);
  }
  return Array.from(found);
}

function extractDelivery(text: string): { available: boolean; info: string | null } {
  const lower = text.toLowerCase();
  const hasKeyword = DELIVERY_KEYWORDS.some((k) => lower.includes(k.toLowerCase()));
  if (!hasKeyword) return { available: false, info: null };

  const lines = text.split("\n");
  const line = lines.find((l) => DELIVERY_KEYWORDS.some((k) => l.toLowerCase().includes(k.toLowerCase())));

  // A single-line caption ("iPhone 17 narxi ... dastavka yo'q murojaat
  // @admin") means `line` IS the whole text — take just a short window
  // around the keyword instead of the whole blob (name/price/contact and
  // all) as the "delivery info".
  let info: string | null;
  if (line && lines.length === 1) {
    const windowMatch = text.match(new RegExp(`(${DELIVERY_KEYWORDS.join("|")})[^@]{0,30}`, "i"));
    info = windowMatch?.[0]?.trim() ?? null;
  } else {
    info = line?.trim() ?? null;
  }

  if (info && isDeliveryNegated(info)) {
    return { available: false, info: null };
  }
  return { available: true, info };
}

function extractSellerContact(text: string): string | null {
  const match = text.match(/@([a-zA-Z0-9_]{4,32})/);
  return match ? `@${match[1]}` : null;
}

/**
 * Fast, deterministic phone number extraction — a Telegram @username is
 * preferred when present (extractSellerContact), but many Uzbek sellers
 * give a phone number instead. Only matches clearly phone-shaped patterns
 * (a "+998"/"998" country-code prefix, or a local number sitting next to an
 * explicit "tel/raqam/phone" keyword) so a bare price digit string is never
 * mistaken for a phone number.
 */
function extractPhone(text: string): string | null {
  const intlMatch = text.match(/(\+?998[\s-]?\d{2}[\s-]?\d{3}[\s-]?\d{2}[\s-]?\d{2})/);
  if (intlMatch) {
    const digits = intlMatch[1].replace(/[\s-]/g, "");
    return digits.startsWith("+") ? digits : `+${digits}`;
  }

  const contextWindow = text.match(/(tel|raqam|phone|contact|aloqa|bog'lanish|звони)[^\n]{0,30}/i);
  if (contextWindow) {
    const digits = contextWindow[0].match(/\d{2}[\s-]?\d{3}[\s-]?\d{2}[\s-]?\d{2}/);
    if (digits) return digits[0].replace(/[\s-]/g, "");
  }

  return null;
}

// Anchors used to find where the product name ENDS in a single-line
// caption ("iPhone 17 narxi 20 million rangi to'q sariq dastavka yo'q
// murojaat @admin") — a seller typing everything as one sentence instead
// of one field per line. Only whole keyword anchors, never bare numbers
// (a product name routinely contains one, e.g. "iPhone 17", "Air Max 270").
const NAME_STOP_KEYWORDS = /\b(narxi|narx|price|цена|rangi|rang|colou?r|цвет|razmer(?:i|lar)?|размер|size|dostavka|yetkazib\s*berish|delivery|достав|murojaat|murojat|contact|bog'lanish|aloqa|звони)\b/i;

function guessName(text: string): string {
  const lines = text
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length === 0) return "";

  // The common, expected shape — one field per line — just uses line 1.
  if (lines.length > 1) {
    return lines[0].replace(/^[^\p{L}\p{N}]+/u, "").slice(0, 120).trim();
  }

  // A single line holding everything: cut the name off at the first
  // recognized field keyword or an @contact handle, instead of treating
  // the whole sentence (price, color, delivery and all) as the name.
  const only = lines[0];
  const stopMatch = only.match(NAME_STOP_KEYWORDS);
  const atIndex = only.indexOf("@");
  const cutPoints = [stopMatch?.index, atIndex >= 0 ? atIndex : undefined].filter((i): i is number => typeof i === "number");

  if (cutPoints.length === 0) {
    return only.replace(/^[^\p{L}\p{N}]+/u, "").slice(0, 120).trim();
  }
  const candidate = only.slice(0, Math.min(...cutPoints)).replace(/^[^\p{L}\p{N}]+/u, "").trim();
  return (candidate.length >= 2 ? candidate : only).slice(0, 120).trim();
}

/**
 * Full heuristic extraction — used directly by the mock AI provider, and as
 * the source-of-truth for sanitizing a real LLM's output.
 */
export function extractProduct(rawCaption: string): ParsedProduct {
  const text = rawCaption ?? "";
  if (!text.trim()) return { ...EMPTY_PARSED_PRODUCT };

  const { price, oldPrice, currency } = extractPrices(text);
  const sizes = extractSizes(text);
  const colors = extractColors(text);
  const delivery = extractDelivery(text);
  const sellerContact = extractSellerContact(text) || extractPhone(text);
  const name = guessName(text);

  // Description = everything after the first line, minus the contact handle.
  const rest = text.split("\n").slice(1).join("\n").replace(/@[a-zA-Z0-9_]{4,32}/g, "").trim();

  return {
    name,
    description: rest || null,
    price,
    oldPrice,
    currency,
    sizes,
    colors,
    category: null, // never guessed — left for the seller/dashboard to set
    deliveryAvailable: delivery.available,
    deliveryInfo: delivery.info,
    sellerContact,
  };
}

/**
 * Cross-checks an AI-produced ParsedProduct against the raw source text and
 * strips out any fact-like field that cannot be verified in the source.
 * This is the guardrail that prevents an LLM from fabricating price, sizes,
 * colors, or delivery promises.
 */
export function sanitizeAgainstSource(candidate: ParsedProduct, rawCaption: string): {
  data: ParsedProduct;
  warnings: string[];
} {
  const truth = extractProduct(rawCaption);
  const warnings: string[] = [];
  const out: ParsedProduct = { ...candidate };

  // Price / oldPrice / currency must match a number we can independently
  // verify appears in the source text.
  if (out.price !== null && out.price !== truth.price) {
    warnings.push(`Dropped unverifiable price ${out.price} (not found in source text).`);
    out.price = truth.price;
  }
  if (out.oldPrice !== null && out.oldPrice !== truth.oldPrice) {
    warnings.push(`Dropped unverifiable old price ${out.oldPrice}.`);
    out.oldPrice = truth.oldPrice;
  }
  if (out.currency && !truth.currency && out.price !== null) {
    // Currency wasn't textually evident — keep AI's currency only as a weak
    // guess when we did find a price; otherwise drop it.
    warnings.push(`Currency "${out.currency}" not explicit in source; kept as best guess.`);
  }

  // Sizes/colors: only keep values that also appear in the heuristic set.
  const verifiedSizes = out.sizes.filter((s) => truth.sizes.includes(s));
  if (verifiedSizes.length !== out.sizes.length) {
    warnings.push("Removed sizes not verifiable in source text.");
  }
  out.sizes = verifiedSizes.length > 0 ? verifiedSizes : truth.sizes;

  const verifiedColors = out.colors.filter((c) =>
    truth.colors.some((t) => t.toLowerCase() === c.toLowerCase())
  );
  if (verifiedColors.length !== out.colors.length) {
    warnings.push("Removed colors not verifiable in source text.");
  }
  out.colors = verifiedColors.length > 0 ? verifiedColors : truth.colors;

  // Delivery: never let the AI assert delivery is available if no delivery
  // keyword exists anywhere in the source.
  if (out.deliveryAvailable && !truth.deliveryAvailable) {
    warnings.push("Removed unverifiable delivery claim.");
    out.deliveryAvailable = false;
    out.deliveryInfo = null;
  }

  if (!out.sellerContact) out.sellerContact = truth.sellerContact;
  if (!out.name) out.name = truth.name;

  return { data: out, warnings };
}
