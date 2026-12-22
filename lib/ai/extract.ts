import { EMPTY_PARSED_PRODUCT, type ParsedProduct } from "./types";
import { parseColors, parseSellerSpecs } from "./seller-specs";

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

/** Numbers that belong to a spec, a phone or a handle — never a price ("RTX 4050", "5000 mAh"). */
const NOT_A_PRICE =
  /@[a-zA-Z0-9_]+|\+?998[\s-]?\d{2}[\s-]?\d{3}[\s-]?\d{2}[\s-]?\d{2}|\b(?:rtx|gtx|rx|ryzen\s*\d|rayzn\s*\d|core\s*i\d)[\s-]*\d{3,5}|\d+\s*(?:mah|gb|mb|tb|hz)(?![a-z])|(?:d[oa]stavka|yetkazib(?:\s*berish)?|доставка|delivery)\s*[:\-]?\s*\d[\d\s.,]*(?:ming|so'?m|сум)?/gi;

// "iPhone 15 850 000": the 15 is the model, not the start of the price. Only
// cut it when a complete price follows, so "iPhone 850 000" stays 850 000.
const MODEL_NUMBER_BEFORE_PRICE =
  /\b(iphone|ipad|air\s*max|air\s*force|galaxy|redmi|poco|note|watch)\s+\d{1,3}(?=\s+(?:\d{1,3}(?:[ .,]\d{3})+|\d{4,}|\d+(?:[.,]\d+)?\s*(?:ming|mln|million|млн))(?![\d]))/gi;

/** "9.5" mln is nine and a half; "1.500" / "1 500" ming is a grouped thousand. */
function parseAmount(raw: string): number {
  const compact = raw.replace(/\s/g, "");
  if (/^\d{1,3}([.,]\d{3})+$/.test(compact)) return Number(compact.replace(/[.,]/g, ""));
  return Number(compact.replace(",", "."));
}

function extractPrices(source: string): { price: number | null; oldPrice: number | null; currency: string | null } {
  const text = source.replace(NOT_A_PRICE, " | ").replace(MODEL_NUMBER_BEFORE_PRICE, "$1 |");
  let currency: string | null = null;
  for (const { regex, currency: cur } of CURRENCY_PATTERNS) {
    if (regex.test(text)) {
      currency = cur;
      break;
    }
  }

  // "ming" (thousand in Uzbek) shorthand, e.g. "750 ming"
  const mingMatch = text.match(/((?:\d{1,3}(?:[ .,]\d{3})+|\d+(?:[.,]\d+)?))\s*ming/i);
  // "million"/"mln"/"млн" shorthand, e.g. "20 million", "1.5 mln" — a seller
  // writing "narxi 20 million" must produce 20 000 000, not a bare "20".
  const millionMatch = text.match(/(\d+(?:[.,]\d+)?)\s*(?:million|mln|млн)/i);

  // Numbers with 3+ digits, optionally grouped with spaces/commas/dots,
  // e.g. 750000 / 750 000 / 750,000
  const priceMatches = [...text.matchAll(/\b\d{1,3}(?:[ .,]\d{3})+\b|\b\d{4,9}\b/g)].map((m) => m[0]);

  const numbers = priceMatches
    .map(normalizeNumber)
    .filter((n): n is number => n !== null && n >= 1000); // ignore small numbers (sizes, phone fragments)

  if (mingMatch) numbers.unshift(Math.round(parseAmount(mingMatch[1]) * 1000));
  if (millionMatch) numbers.unshift(Math.round(parseAmount(millionMatch[1]) * 1_000_000));
  // Dollar prices are short ("$120"), below the 4-digit rule above.
  const dollar = text.match(/\$\s*(\d{2,6})(?![\d.,])|(?<![\d.,])(\d{2,6})\s*(?:\$|usd\b)/i);
  if (dollar && numbers.length === 0) numbers.push(Number(dollar[1] ?? dollar[2]));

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

/** "40-44" -> 40..44; "S, M" stays as written. */
function expandSizes(value: string): string[] {
  // "30x20" is one dimension, not two sizes.
  if (/\d\s*[x×х*]\s*\d/i.test(value)) return [value];
  const range = value.match(/^(\d{2})\s*(?:-|dan)\s*(\d{2})/);
  if (range && Number(range[2]) > Number(range[1]) && Number(range[2]) - Number(range[1]) <= 15) {
    return Array.from({ length: Number(range[2]) - Number(range[1]) + 1 }, (_, i) => String(Number(range[1]) + i));
  }
  return value.match(/\d{2}(?:[.,]5)?|(?<![A-Z])(?:XXXL|XXL|XL|XS|S|M|L)(?![A-Z])/g) ?? [];
}

function extractSizes(text: string): string[] {
  // The labeled-attribute parser reads "40,41,42 razmer" correctly; the
  // looser scan below is only for text it doesn't recognize.
  const spec = parseSellerSpecs(text, "uz").find((s) => s.key === "size");
  const parsed = spec ? expandSizes(spec.value) : [];
  if (parsed.length) return parsed;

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

function extractDelivery(text: string, productName: string): { available: boolean; info: string | null } {
  const spec = parseSellerSpecs(text, "uz", { productName }).find((s) => s.key === "delivery");
  // "dastavka yo'q" mentions delivery but must never be reported as available.
  if (!spec || spec.value === "yo'q") return { available: false, info: null };
  // Keep the seller's own clause as the stored delivery text.
  return { available: true, info: spec.clause || spec.value };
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
// of one field per line. Besides keywords: the first comma, a memory/percent
// spec and a price-like number. Bare small numbers never cut (a product name
// routinely contains one, e.g. "iPhone 17", "Air Max 270").
const NAME_STOPS: RegExp[] = [
  /(?<![\p{L}\p{N}])(?:narxi?|price|цена|rangi|rang|colou?r|цвет|razmer\p{L}*|размер|size|o['ʻʼ’‘]?lcham\p{L}*|d[oa]stavka|yetkazib|delivery|достав\p{L}*|murojaat|murojat|contact|bog['ʻʼ’‘]lanish|aloqa|звони|xotira|batareya|akkumulyator|holati|karobka|quti|kafolat|garantiya|operativ\p{L}*|protsess\p{L}*|video\s*karta|videokarta)(?![\p{L}\p{N}])/iu,
  /@/,
  /(?<![\p{L}\p{N}])\d{2}(?:\s*[,/–-]\s*\d{2})*\s*(?:razmer|размер|size|o['ʻʼ’‘]?lcham)/iu,
  /(?<![\p{L}\p{N}])\d{1,2}\s*\/\s*\d{2,4}(?![\p{L}\p{N}])/u,
  /[,;](?!\d)|(?<!\d),/,
  /(?<![\p{L}\p{N}])(?:\d{1,2}\s*\/\s*)?\d{1,4}\s*(?:gb|tb|гб|%)/iu,
  // Space-grouped prices are matched narrowly so "Air Max 270 850 000" keeps its 270.
  /(?<![\p{L}\p{N}]|(?:rtx|gtx|rx|ryzen|core|iphone|redmi|poco|galaxy)\s)(?:\d{1,2} \d00 000|\d{1,3}(?: 000)+|\d{1,3}(?:[.,]\d{3})+|\d{5,9}|\d+(?:[.,]\d+)?\s*(?:mln|million|ming|so'm|\$)|\$\s*\d+)(?![\p{L}\p{N}])/iu,
];

function cutName(line: string): string {
  const clean = line.replace(/^[^\p{L}\p{N}]+/u, "");
  const cuts = NAME_STOPS.map((stop) => clean.match(stop)?.index).filter((i): i is number => typeof i === "number");
  const candidate = cuts.length ? clean.slice(0, Math.min(...cuts)).replace(/[\s,;:.\-–—]+$/, "") : clean.trim();
  return (candidate.length >= 2 ? candidate : clean).slice(0, 120).trim();
}

function guessName(text: string): string {
  const first = text
    .split("\n")
    .map((l) => l.trim())
    .find((l) => l.length > 0);
  return first ? cutName(first) : "";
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
  const colors = parseColors(text);
  const sellerContact = extractSellerContact(text) || extractPhone(text);
  const name = guessName(text);
  const delivery = extractDelivery(text, name);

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
