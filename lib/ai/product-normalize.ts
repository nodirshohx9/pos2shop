/**
 * Deterministic product-name normalization — the "product understanding"
 * layer that sits between raw seller input and everything downstream
 * (caption generation, preview rendering, internet photo search).
 *
 * Why this exists: a seller's raw text is often messy ("nomi iphone 17 pro
 * max", "nomi iphone", or a whole sentence with price/color mixed in) and
 * was previously used AS-IS for the product's stored name, brand, and
 * category (brand/category were simply always null). That produced ugly
 * titles ("NOMI IPHONE 17 PRO MAX" once a caption template upper-cased it)
 * and meant nothing downstream ever knew this was a smartphone vs. shoes.
 *
 * This is intentionally a fast, free, zero-network, deterministic pass — no
 * Gemini call — so it runs on every keystroke of the composer flow with zero
 * latency/cost, and never depends on quota. It deliberately does NOT try to
 * be exhaustive; it recognizes a fixed catalog of common brands/product
 * lines plus a category keyword fallback, and is honest about how sure it
 * is via `confidence`, so callers (image search, caption prompt) can choose
 * safe behavior when the input is too thin to name a precise model.
 */

import { stripTrailingColors } from "./seller-specs";

export type ProductCategory = "smartphone" | "footwear" | "clothing" | "electronics" | "accessory" | "beauty" | "home" | "other";

/**
 * "exact" — a specific model was identified (brand + product line + model,
 *   e.g. "Apple iPhone 17 Pro Max"). Safe to search the internet for a
 *   matching photo, safe to present as a precise product.
 * "generic" — the brand/product line (or just a category) is known, but no
 *   specific model — e.g. bare "iphone" or "nike". NEVER search for a photo
 *   of a specific model for this (that's exactly how a random, wrong phone
 *   photo ends up on a post) — use the category/brand-themed template
 *   fallback instead.
 * "unknown" — nothing recognized; the cleaned raw text is used as-is.
 */
export type NameConfidence = "exact" | "generic" | "unknown";

export interface NormalizedProductName {
  brand: string | null;
  productLine: string | null;
  model: string | null;
  /** The clean title to display everywhere (caption, preview, product list). */
  fullDisplayName: string;
  category: ProductCategory | null;
  confidence: NameConfidence;
}

// Field-label words a seller sometimes types literally as part of their
// answer ("nomi iphone 17 pro max" in response to "what's the product
// name?") — stripped from the START of the text, in any of the 3 UI
// languages, so they never end up as part of the displayed title.
const LEADING_LABEL_ONLY = /^(nomi|nom|modeli|model|nazvaniye|название|наименование|товар|name)\s*[:\-]?\s*/i;

// A leading label that's followed by its OWN value, not the product name —
// "rangi qora nike air max" — the label+value pair (both) need stripping,
// not just the label, or the color word ends up glued to the front of the
// title.
const LEADING_LABEL_WITH_VALUE = /^(rangi|rang|narxi|narx|razmeri?|o'lchami?|size|colou?r|price)\s+\S+\s*/i;

// If the seller answered with one long sentence instead of a clean name
// ("iphone 17 pro max, rangi orange"), cut the title off at the first other
// field it starts describing — color/price/size/delivery/contact are all
// captured separately (lib/ai/extract.ts / the composer's own fields), so
// leaving them in the NAME is always noise, never information.
const TRAILING_FIELD_NOISE = /\b(rangi|rang|colou?r|цвет|narxi|narx|price|цена|razmer(?:i|lar)?|размер|size|dostavka|dastavka|yetkazib\s*berish|delivery|достав|murojaat|murojat|contact|bog'lanish|aloqa|звони)\b/i;

// A label with no value AFTER the name instead of before it — "iphone 17 pro
// max nomi" (a seller habitually appending the field word at the end).
const TRAILING_LABEL_ONLY = /\s+(nomi|nom|modeli|model)\s*$/i;

// The same idea for spec words, and for values that are never part of a title
// (memory, battery percent) — each gets its own labeled line in the caption.
const SPEC_FIELD_NOISE =
  /(?<![\p{L}\p{N}])(?:xotira|batareya|akkumulyator|holati|karobka|quti|kafolat|garantiya|hujjat|material|operativ\p{L}*|protsess\p{L}*|video\s*karta|videokarta|o'lcham\p{L}*)(?![\p{L}\p{N}])/iu;
const SPEC_VALUES = /(?<![\p{L}\p{N}])(?:\d{1,2}\s*\/\s*\d{2,4}(?:\s*(?:gb|гб))?|\d{1,4}\s*(?:gb|tb|гб|тб)|\d{2,3}\s*%)(?![\p{L}\p{N}])/giu;

/** "40,41,42 razmer" — the numbers belong to the size line, not the title. */
const SIZES_BEFORE_KEYWORD = /(?<![\p{L}\p{N}])\d{2}(?:\s*[,/–-]\s*\d{2})*\s*(?=(?:razmer|размер|size|o'lcham))/giu;

function cleanProductTitle(raw: string): string {
  let text = raw.trim().replace(/[ʻʼ’‘`´]/g, "'");

  // Strip leading field-label noise, alternating both forms, a few rounds —
  // handles "nomi iphone...", "rangi qora nike...", and even both combined.
  for (let i = 0; i < 3; i++) {
    const stripped = text.replace(LEADING_LABEL_ONLY, "").replace(LEADING_LABEL_WITH_VALUE, "");
    if (stripped === text) break;
    text = stripped.trim();
  }

  text = text.replace(SIZES_BEFORE_KEYWORD, "");

  const noiseMatch = text.match(TRAILING_FIELD_NOISE);
  if (noiseMatch && noiseMatch.index !== undefined && noiseMatch.index > 0) {
    text = text.slice(0, noiseMatch.index);
  }

  for (const cut of [SPEC_FIELD_NOISE, /[;\n]|,(?!\d)|(?<!\d),/]) {
    const index = text.match(cut)?.index;
    if (index && /\p{L}/u.test(text.slice(0, index))) text = text.slice(0, index);
  }
  text = text.replace(SPEC_VALUES, " ").replace(/\s{2,}/g, " ").trim();
  text = stripTrailingColors(text);

  text = text.replace(TRAILING_LABEL_ONLY, "");

  // Trim leftover punctuation/whitespace from the cut ("iphone 17 pro max," -> "iphone 17 pro max").
  text = text.replace(/[\s,;.\-–—]+$/g, "").trim();
  return text || raw.trim();
}

/** Capitalizes just the first letter — safe for text we don't otherwise recognize (never mangles an acronym like "PS5" or "LG"). */
function capitalizeFirst(s: string): string {
  if (!s) return s;
  return s.charAt(0).toUpperCase() + s.slice(1);
}

// Canonical casing for common model-variant words, applied word-by-word to
// whatever's left after the brand/product-line keyword is removed — e.g.
// "17 pro max" -> "17 Pro Max", "s24 ultra" -> "S24 Ultra".
const VARIANT_WORD_CASING: Record<string, string> = {
  pro: "Pro",
  max: "Max",
  plus: "Plus",
  ultra: "Ultra",
  mini: "Mini",
  lite: "Lite",
  air: "Air",
  note: "Note",
  se: "SE",
  fe: "FE",
  gt: "GT",
  neo: "Neo",
  prime: "Prime",
  edge: "Edge",
  turbo: "Turbo",
  fold: "Fold",
  flip: "Flip",
};

function titleCaseModel(model: string): string {
  return model
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => {
      const lower = word.toLowerCase();
      if (VARIANT_WORD_CASING[lower]) return VARIANT_WORD_CASING[lower];
      if (/^\d/.test(word)) return word.toUpperCase(); // "17", "s24" -> "17", "S24"
      return capitalizeFirst(lower);
    })
    .join(" ");
}

/** A model needs at least a digit or a known variant word — plain leftover words ("Pro Max" with no number is fine, but bare junk text isn't a model). */
function looksLikeAModel(text: string): boolean {
  if (!text) return false;
  if (/\d/.test(text)) return true;
  const lower = text.toLowerCase();
  return Object.keys(VARIANT_WORD_CASING).some((w) => new RegExp(`\\b${w}\\b`).test(lower));
}

interface BrandCatalogEntry {
  brand: string;
  productLine: string | null;
  category: ProductCategory;
  /** Matches the product-line keyword(s) in the cleaned title. */
  match: RegExp;
}

const BRAND_CATALOG: BrandCatalogEntry[] = [
  { brand: "Apple", productLine: "iPhone", category: "smartphone", match: /\biphones?\b/i },
  { brand: "Apple", productLine: "iPad", category: "electronics", match: /\bipads?\b/i },
  { brand: "Apple", productLine: "MacBook", category: "electronics", match: /\bmacbook\b/i },
  { brand: "Apple", productLine: "AirPods", category: "electronics", match: /\bairpods?\b/i },
  { brand: "Apple", productLine: "Apple Watch", category: "accessory", match: /\bapple\s*watch\b/i },
  { brand: "Samsung", productLine: "Galaxy", category: "smartphone", match: /\bgalaxy\b|\bsamsung\b/i },
  { brand: "Xiaomi", productLine: "Redmi", category: "smartphone", match: /\bredmi\b/i },
  { brand: "Xiaomi", productLine: "Poco", category: "smartphone", match: /\bpoco\b/i },
  { brand: "Xiaomi", productLine: "Mi", category: "smartphone", match: /\bxiaomi\b/i },
  { brand: "Huawei", productLine: null, category: "smartphone", match: /\bhuawei\b/i },
  { brand: "Nike", productLine: "Air Max", category: "footwear", match: /\bair\s*max\b/i },
  { brand: "Nike", productLine: "Air Force", category: "footwear", match: /\bair\s*force\b/i },
  { brand: "Nike", productLine: null, category: "footwear", match: /\bnike\b/i },
  { brand: "Adidas", productLine: null, category: "footwear", match: /\badidas\b/i },
  { brand: "Puma", productLine: null, category: "footwear", match: /\bpuma\b/i },
  { brand: "New Balance", productLine: null, category: "footwear", match: /\bnew\s*balance\b/i },
];

// Category keyword fallback — used when nothing in BRAND_CATALOG matches, so
// even an unbranded item ("qora krossovka", "oq ko'ylak") still gets a
// sensible category for preview styling/caption tone, without ever claiming
// a specific brand/model that wasn't given.
const CATEGORY_KEYWORDS: Array<{ category: ProductCategory; words: RegExp }> = [
  { category: "smartphone", words: /\b(telefon|smartfon|smartphone|phone)\b/i },
  { category: "footwear", words: /\b(krossovka|krossovkalar|oyoq\s*kiyim|poyabzal|botinka|tufli|shoes|sneakers?)\b/i },
  { category: "clothing", words: /\b(kiyim|ko'ylak|koylak|kurtka|palto|futbolka|shim|ko'ylagi|dress|jacket|shirt|pants|libos)\b/i },
  { category: "electronics", words: /\b(noutbuk|laptop|kompyuter|planshet|quloqchin|naushnik|headphones?|monitor|klaviatura|videokarta|protsessor|processor)\b/i },
  { category: "accessory", words: /\b(sumka|hamyon|kamar|ko'zoynak|soat|zargarlik|bag|wallet|belt|sunglasses|watch|jewelry)\b/i },
  { category: "beauty", words: /\b(parfyum|atir|krem|kosmetika|lipstik|perfume|cosmetics?)\b/i },
  { category: "home", words: /\b(mebel|divan|stol|stul|idish|furniture)\b/i },
];

function guessCategoryFromText(text: string): ProductCategory | null {
  for (const { category, words } of CATEGORY_KEYWORDS) {
    if (words.test(text)) return category;
  }
  return null;
}

/**
 * Normalizes a raw seller-typed product name into a structured, clean
 * result. Pure and deterministic — safe to call on every draft update.
 */
export function normalizeProductName(rawName: string): NormalizedProductName {
  const cleaned = cleanProductTitle(rawName || "");
  if (!cleaned) {
    return { brand: null, productLine: null, model: null, fullDisplayName: rawName?.trim() || "", category: null, confidence: "unknown" };
  }

  for (const entry of BRAND_CATALOG) {
    const match = cleaned.match(entry.match);
    if (!match) continue;

    // Whatever's left after removing the brand name and the matched
    // product-line keyword is the candidate model text.
    const withoutBrand = cleaned.replace(new RegExp(entry.brand, "i"), "");
    const remainder = withoutBrand.replace(entry.match, "").replace(/[,\-–—]/g, " ").trim();

    if (remainder && looksLikeAModel(remainder)) {
      const model = titleCaseModel(remainder);
      const fullDisplayName = [entry.brand, entry.productLine, model].filter(Boolean).join(" ");
      return { brand: entry.brand, productLine: entry.productLine, model, fullDisplayName, category: entry.category, confidence: "exact" };
    }

    const fullDisplayName = [entry.brand, entry.productLine].filter(Boolean).join(" ");
    return { brand: entry.brand, productLine: entry.productLine, model: null, fullDisplayName, category: entry.category, confidence: "generic" };
  }

  // No brand/product-line recognized — still try a plain category guess,
  // and fall back to the cleaned raw text (lightly capitalized) as the title.
  return {
    brand: null,
    productLine: null,
    model: null,
    fullDisplayName: capitalizeFirst(cleaned),
    category: guessCategoryFromText(cleaned),
    confidence: "unknown",
  };
}
