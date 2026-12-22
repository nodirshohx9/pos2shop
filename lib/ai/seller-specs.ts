import type { Lang } from "@/lib/telegram/i18n";

/**
 * Turns the seller's own raw message(s) into labeled attribute lines
 * ("color: to'q sariq", "battery: 92%"...). Deterministic and zero-network,
 * so it works with no AI at all. Values are always the seller's own words —
 * nothing here is ever inferred or invented.
 */

export type SpecKey =
  | "color"
  | "ram"
  | "storage"
  | "cpu"
  | "gpu"
  | "screen"
  | "battery"
  | "condition"
  | "size"
  | "material"
  | "box"
  | "documents"
  | "boxdocs"
  | "warranty"
  | "set"
  | "custom"
  | "note"
  | "delivery";

export interface SellerSpec {
  key: SpecKey;
  /** The seller's (or AI's) own label — only for "custom" lines. */
  label?: string;
  /** Empty only for "note" lines the seller wrote without any label. */
  value: string;
  emoji?: string;
  /** Delivery only: the seller's clause including the keyword ("dostavka bor Toshkent"). */
  clause?: string;
}

const EMOJI: Record<SpecKey, string> = {
  color: "🎨",
  ram: "🧠",
  storage: "💾",
  cpu: "⚙️",
  gpu: "🎮",
  screen: "🖥",
  battery: "🔋",
  condition: "✨",
  size: "📏",
  material: "🧵",
  box: "📦",
  documents: "📄",
  boxdocs: "📦",
  warranty: "🛡",
  set: "🎁",
  custom: "🔹",
  note: "🔹",
  delivery: "🚚",
};

const LABEL: Record<Exclude<SpecKey, "custom" | "note">, Record<Lang, string>> = {
  color: { uz: "Rang", ru: "Цвет", en: "Color" },
  ram: { uz: "Operativ xotira", ru: "Оперативная память", en: "RAM" },
  storage: { uz: "Xotira", ru: "Память", en: "Storage" },
  cpu: { uz: "Protsessor", ru: "Процессор", en: "Processor" },
  gpu: { uz: "Video karta", ru: "Видеокарта", en: "Graphics card" },
  screen: { uz: "Ekran", ru: "Экран", en: "Screen" },
  battery: { uz: "Batareya", ru: "Батарея", en: "Battery" },
  condition: { uz: "Holati", ru: "Состояние", en: "Condition" },
  size: { uz: "O'lcham", ru: "Размер", en: "Size" },
  material: { uz: "Material", ru: "Материал", en: "Material" },
  box: { uz: "Karobka", ru: "Коробка", en: "Box" },
  documents: { uz: "Hujjat", ru: "Документы", en: "Documents" },
  boxdocs: { uz: "Karobka va hujjat", ru: "Коробка и документы", en: "Box and documents" },
  warranty: { uz: "Kafolat", ru: "Гарантия", en: "Warranty" },
  set: { uz: "Komplekt", ru: "Комплект", en: "In the box" },
  delivery: { uz: "Yetkazib berish", ru: "Доставка", en: "Delivery" },
};

const YES: Record<Lang, string> = { uz: "bor", ru: "есть", en: "yes" };
const NO: Record<Lang, string> = { uz: "yo'q", ru: "нет", en: "no" };

const ORDER: SpecKey[] = [
  "color",
  "ram",
  "storage",
  "cpu",
  "gpu",
  "screen",
  "battery",
  "condition",
  "size",
  "material",
  "box",
  "documents",
  "boxdocs",
  "set",
  "warranty",
  "custom",
  "note",
  "delivery",
];

// ---------------------------------------------------------------------------
// Regex building blocks. JS "\b" does not work with Cyrillic or with Uzbek
// apostrophes, so every pattern is wrapped in explicit letter boundaries.
// ---------------------------------------------------------------------------

const B = "(?<![\\p{L}\\p{N}'])";
const E = "(?![\\p{L}\\p{N}'])";

function re(source: string, flags = "iu"): RegExp {
  return new RegExp(source, flags);
}

/** A whole word/phrase (boundaries on both sides). */
function word(source: string, flags = "iu"): RegExp {
  return re(`${B}(?:${source})${E}`, flags);
}

/** Unifies the many apostrophe characters used in Uzbek Latin text. */
export function normalizeApostrophes(text: string): string {
  return text.replace(/[ʻʼ’‘`´′]/g, "'");
}

function capitalize(s: string): string {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

function tidy(s: string): string {
  return s
    .replace(/\s+/g, " ")
    .replace(/^[\s,.;:!\-–—=|/]+|[\s,;:\-–—=|/]+$/g, "")
    .replace(/\.$/, "")
    .trim();
}

const YES_WORDS = "bor|mavjud|bop|есть|имеется|yes";
const NO_WORDS = "yo'q|yoq|mavjud emas|нет|без|no";

// ---------------------------------------------------------------------------
// Colors
// ---------------------------------------------------------------------------

interface ColorEntry {
  pattern: string;
  en: string;
}

// Longest / most specific first: "to'q sariq" means orange, not "dark yellow".
const COLORS: ColorEntry[] = [
  { pattern: "to'?q\\s*sariq|olov\\s*rang|apelsin\\s*rang|[oa]r[ae]n[jd]?[ij]*[iy]?v[a-z]*|orange|оранжев\\p{L}*", en: "orange" },
  { pattern: "havo\\s*rang|havorang|голуб\\p{L}*|sky\\s*blue", en: "light blue" },
  { pattern: "qora|black|ч[её]рн\\p{L}*", en: "black" },
  { pattern: "oq|white|бел(?:ый|ая|ое|ые|ого)", en: "white" },
  { pattern: "qizil|red|красн\\p{L}*", en: "red" },
  { pattern: "ko'k|kok|кўк|moviy|blue|син(?:ий|яя|ее|ие)", en: "blue" },
  { pattern: "yashil|green|зел[её]н\\p{L}*", en: "green" },
  { pattern: "sariq|yellow|ж[её]лт\\p{L}*", en: "yellow" },
  { pattern: "pushti|pink|розов\\p{L}*", en: "pink" },
  { pattern: "jigar\\s*rang|brown|коричнев\\p{L}*", en: "brown" },
  { pattern: "kul\\s*rang|gr[ae]y|сер(?:ый|ая|ое|ые)", en: "gray" },
  { pattern: "binafsha(?:\\s*rang)?|siyoh\\s*rang|fiolet[a-z]*|purple|violet|фиолетов\\p{L}*", en: "purple" },
  { pattern: "tilla\\s*rang|tilla|oltin\\s*rang|oltin|gold(?:en)?|золот\\p{L}*", en: "gold" },
  { pattern: "kumush\\s*rang|kumush|silver|серебр\\p{L}*", en: "silver" },
  { pattern: "(?:tabiiy|natural)\\s*titan(?:ium)?|titan(?:ium)?(?:\\s*rang)?|титан\\p{L}*", en: "titanium" },
  { pattern: "grafit(?:\\s*rang)?|graphite|графит\\p{L}*", en: "graphite" },
  { pattern: "bej(?:\\s*rang)?|beige|бежев\\p{L}*", en: "beige" },
  { pattern: "feruza(?:\\s*rang)?|turquoise|бирюзов\\p{L}*", en: "turquoise" },
  { pattern: "bordo|burgundy|бордов\\p{L}*", en: "burgundy" },
  { pattern: "xaki|khaki|хаки", en: "khaki" },
  { pattern: "qaymoq\\s*rang|sut\\s*rang|cream|кремов\\p{L}*", en: "cream" },
];

const COLOR_MODIFIER = "(?:to'?q|toq|och|тўқ|dark|light|т[её]мно[-\\s]?|светло[-\\s]?)";
const COLOR_ALT = COLORS.map((c) => c.pattern).join("|");
const COLOR_PHRASE = `(?:${COLOR_MODIFIER}[\\s-]*)?(?:${COLOR_ALT})`;
const COLOR_GLOBAL = word(COLOR_PHRASE, "giu");

/** Every color the text mentions, in the seller's own wording ("To'q sariq"). */
export function parseColors(text: string): string[] {
  const found = new Map<string, string>();
  const source = normalizeApostrophes(text);
  for (const m of source.matchAll(COLOR_GLOBAL)) {
    if (describesPart(source.slice(m.index + m[0].length))) continue;
    const value = tidy(m[0]);
    found.set(value.toLowerCase(), capitalize(value.toLowerCase()));
  }
  return [...found.values()];
}

/** Drops color words hanging off the end of a title ("Air Force 1 qora") — color has its own line. */
export function stripTrailingColors(title: string): string {
  let text = title.trim();
  for (;;) {
    const next = text.replace(re(`[\\s,\\-–]+${COLOR_PHRASE}$`), "").trim();
    if (next === text || !next) return text;
    text = next;
  }
}

/** English color name for image search ("to'q sariq" -> "orange"). Returns the input when unknown. */
export function colorToEnglish(color: string): string {
  const text = normalizeApostrophes(color).trim().toLowerCase();
  for (const entry of COLORS) {
    const match = text.match(word(entry.pattern));
    if (!match) continue;
    const before = text.slice(0, match.index);
    if (/(to'?q|toq|тўқ|dark|т[её]мно)[\s-]*$/u.test(before)) return `dark ${entry.en}`;
    if (/(och|light|светло)[\s-]*$/u.test(before)) return `light ${entry.en}`;
    return entry.en;
  }
  return text;
}

// ---------------------------------------------------------------------------
// Field keywords — used to know where one attribute ends and the next begins.
// ---------------------------------------------------------------------------

const KW = {
  color: "rangi|rangli|rang|ranggi|colou?r|цвет\\p{L}*",
  ram: "operativ\\p{L}*(?:\\s*xotira\\p{L}*)?|operatifka|tezkor\\s*xotira|ram|озу|оперативк\\p{L}*",
  storage: "xotira\\p{L}*|hotira\\p{L}*|память|памяти|memory|storage|ssd|hdd|nvme",
  cpu: "protses+[oa]?r\\p{L}*|protsesr|prosessor\\p{L}*|processor|процессор\\p{L}*|cpu|chipset|chip",
  gpu: "video\\s*karta\\p{L}*|videokarta\\p{L}*|grafik\\s*karta\\p{L}*|видеокарт\\p{L}*|gpu",
  screen: "monitor|ekran\\p{L}*|displey\\p{L}*|display|экран\\p{L}*|дисплей\\p{L}*",
  battery: "batar[ae]y\\p{L}*|batare\\p{L}*|akkum\\p{L}*|akum\\p{L}*|akb|аккумулятор\\p{L}*|акб|батаре\\p{L}*|battery",
  condition: "holati?|xolati?|состояни\\p{L}*|condition",
  size: "razmer\\p{L}*|razmir\\p{L}*|o'?lcham\\p{L}*|размер\\p{L}*|sizes?",
  material: "materiali?|материал\\p{L}*",
  box: "kar[oa][bp]ka\\p{L}*|korobka\\p{L}*|quti\\p{L}*|коробк\\p{L}*|box",
  documents: "hujjat\\p{L}*|xujjat\\p{L}*|d[ao]kument\\p{L}*|документ\\p{L}*|pasport\\p{L}*",
  set: "kompl[ei]kt\\p{L}*|комплект\\p{L}*",
  warranty: "kafolat\\p{L}*|kafillik|g[ae]r[ae]nt[iy]+[ay]?\\p{L}*|гаранти\\p{L}*|warranty",
  delivery: "d[oa]stavka\\p{L}*|yetkazib(?:\\s*ber\\p{L}*)?|etkazib(?:\\s*ber\\p{L}*)?|yetkazish\\p{L}*|доставк\\p{L}*|delivery|shipping",
} as const;

type KeywordKey = keyof typeof KW;

const PRICE_KW = "narxi?|price|цена|нарх\\p{L}*";
const CONTACT_KW = "murojaat\\p{L}*|murojat\\p{L}*|bog'lanish\\p{L}*|bog'laning|aloqa\\p{L}*|buyurtma\\s*uchun|tel(?:efon)?\\s*raqam\\p{L}*|raqam\\p{L}*|tel|contact|admin|звони\\p{L}*|пишите";

/** True when the text mentions this attribute by name (used to ground AI-extracted facts). */
export function mentionsAttribute(key: SpecKey, text: string): boolean {
  const source = key === "boxdocs" ? `${KW.box}|${KW.documents}` : (KW as Record<string, string>)[key];
  if (!source) return false;
  return word(source).test(normalizeApostrophes(text));
}

/** Which known attribute an (AI or seller) label refers to, if any. */
export function classifyLabel(label: string): SpecKey | null {
  const text = normalizeApostrophes(label);
  // RAM before storage: "operativ xotira" contains "xotira".
  for (const key of Object.keys(KW) as KeywordKey[]) {
    if (word(KW[key]).test(text)) return key;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Parsing
// ---------------------------------------------------------------------------

export interface ParseOptions {
  productName?: string | null;
}

interface Line {
  text: string;
}

/** Removes (blanks out) the first match so no later rule reads it again. Returns the match. */
function take(line: Line, pattern: RegExp): RegExpMatchArray | null {
  const match = line.text.match(pattern);
  if (!match || match.index === undefined) return null;
  line.text = `${line.text.slice(0, match.index)} \u0000 ${line.text.slice(match.index + match[0].length)}`;
  return match;
}

const ANY_KEYWORD = [...Object.values(KW), PRICE_KW, CONTACT_KW].join("|");

/**
 * The free text written right after a keyword, up to the next keyword — or,
 * when nothing follows it, the words right before it.
 */
function takeFreeValue(line: Line, keyword: string, maxLength = 60): string | null {
  const match = line.text.match(word(keyword));
  if (!match || match.index === undefined) return null;

  const start = match.index;
  const afterStart = start + match[0].length;
  const rest = line.text.slice(afterStart);
  const stop = rest.match(word(ANY_KEYWORD));
  let end = afterStart + (stop?.index ?? rest.length);
  const nul = line.text.indexOf("\u0000", afterStart);
  if (nul >= 0 && nul < end) end = nul;

  let value = tidy(line.text.slice(afterStart, end));
  let from = start;
  if (!value) {
    const before = line.text.slice(0, start);
    const segmentStart = before.lastIndexOf("\u0000") + 1;
    value = tidy(before.slice(segmentStart));
    if (value) from = segmentStart;
    end = afterStart;
  }
  value = value.slice(0, maxLength).trim();
  line.text = `${line.text.slice(0, from)} \u0000 ${line.text.slice(end)}`;
  return value || "";
}

/** "bor" / "yo'q" in the reader's language, or the seller's own text. */
function presence(value: string, lang: Lang): string {
  if (!value) return YES[lang];
  if (re(`^(?:${YES_WORDS})$`).test(value)) return YES[lang];
  if (re(`^(?:${NO_WORDS})$`).test(value)) return NO[lang];
  return value;
}

const DURATION = "\\d+\\s*(?:yillik|oylik|kunlik|haftalik|oy|yil|kun|hafta|месяц\\p{L}*|мес|года|год|лет|дней|дня|months?|years?|days?|weeks?)";
const GB = "(?:gb|гб|tb|тб)";
const SIZE_TOKEN = "(?:\\d{2}(?:[.,]5)?|xxxl|xxl|xl|xs|s|m|l)";
const SIZE_LIST = `${SIZE_TOKEN}(?:\\s*(?:[-–—/]|va|dan)\\s*${SIZE_TOKEN}(?:\\s*gacha)?)*`;
const CONDITION_WORDS = "yangi|ideal(?:\\s*holatda)?|a'lo|zo'r|yaxshi|b\\s*/\\s*u|ishlatilgan|yangidek|xuddi\\s*yangi(?:dek)?|новый|новое|новая|б\\s*/\\s*у|идеал\\p{L}*|отличное|new|used|excellent";
const MATERIAL_WORDS = "(?:100\\s*%\\s*)?(?:tabiiy\\s+|sun'iy\\s+|натуральная\\s+|genuine\\s+)?(?:charm|teri|paxta|ipak|jun|zamsha|zamш|denim|kashmir|poliester|кожа|хлопок|замша|шерсть|leather|cotton|silk|suede|wool)";
const CPU_MODELS = "(?:intel\\s+)?core\\s*i[3579](?:[-\\s]?\\d{4,5}[a-z]{0,2})?|(?:amd\\s+)?r(?:y|ay)z[ae]?n(?:\\s*[3579](?![\\p{N}]))?(?:\\s*\\d{4}[a-z]{0,2})?|snapdragon(?:\\s*\\d[\\w+]*(?:\\s*gen\\s*\\d)?)?|(?:mediatek\\s+)?(?:dimensity|helio)\\s*[a-z]?\\d+|exynos\\s*\\d+|apple\\s+m[1-4](?:\\s*(?:pro|max))?|intel\\s+(?:celeron|pentium|xeon)";
const GPU_MODELS = "(?:nvidia\\s+|geforce\\s+|amd\\s+radeon\\s+)?(?:rtx|gtx|rx)\\s*\\d{3,4}(?:\\s*(?:ti|super|xt))?(?:\\s*\\d{1,2}\\s*(?:gb|гб))?";
const SCREEN_HINTS = "\\d{1,2}(?:[.,]\\d)?\\s*(?:dyuym\\p{L}*|duym\\p{L}*|inch(?:es)?|дюйм\\p{L}*|\")|(?:super\\s+)?(?:amoled|oled|retina|qled|ips)(?:\\s*(?:4k|2k|full\\s*hd|fhd|\\d{2,3}\\s*(?:hz|гц)))*|\\d{2,3}\\s*(?:hz|гц)";
const DELIVERY_EXTRA = "viloyat\\p{L}*|pochta\\p{L}*|kargo|bts|olib\\s*ket\\p{L}*|самовывоз|регион\\p{L}*";

const FILLER = word(
  "assalomu\\s*alaykum|salom|sotiladi|sotaman|sotuvda|sotuvga|продаю|продается|продаётся|for\\s*sale|yozing|yozinglar|qo'ng'iroq\\s*qiling|batafsil|lichkaga|so'm|sum|сум|uzs|usd|dollar|uchun|va|ham|и|and",
  "giu"
);

/** Strips contact handles, phones and price expressions — those are printed on their own lines elsewhere. */
function stripPriceAndContact(line: Line) {
  const blank = (pattern: RegExp) => {
    line.text = line.text.replace(pattern, " \u0000 ");
  };
  blank(/https?:\/\/\S+|t\.me\/\S+/giu);
  blank(/@[a-zA-Z0-9_]{3,32}/g);
  blank(/\+?998[\s-]?\d{2}[\s-]?\d{3}[\s-]?\d{2}[\s-]?\d{2}/g);
  blank(/(?<![\p{L}\p{N}])\d{2}[\s-]\d{3}[\s-]\d{2}[\s-]\d{2}(?![\p{N}])/gu);

  // "eski narxi 10 000 000", "narxi: 9.5 mln", "20 million", "$450"
  const amount = "\\d[\\d\\s.,]*\\d|\\d";
  const unit = "mln|million|milion|млн|ming|тыс\\p{L}*|so'm|som|sum|сум|uzs|usd|eur|rub|руб\\p{L}*|dollar|у\\.?е\\.?|\\$|€";
  blank(re(`${B}(?:eski\\s+|avvalgi\\s+|старая\\s+)?(?:${PRICE_KW})${E}\\s*[:\\-–—]?\\s*(?:(?:\\$|€)?\\s*(?:${amount})\\s*(?:(?:${unit})(?![\\p{L}]))?\\$?)?`, "giu"));
  blank(re(`(?:\\$|€)\\s*(?:${amount})`, "giu"));
  const deliveryBefore = re(`(?:${KW.delivery})\\s*[:\\-–]?\\s*$`);
  line.text = line.text.replace(re(`(?<![\\p{L}\\p{N}])(?:${amount})\\s*(?:${unit})(?![\\p{L}\\p{N}])\\$?`, "giu"), (found: string, offset: number, all: string) =>
    deliveryBefore.test(all.slice(0, offset)) ? found : " \u0000 "
  );
  // A bare 4+ digit (or digit-grouped) number that is not a part of a model or a spec.
  blank(
    re(
      `(?<![\\p{L}\\p{N}\\-/]|(?:rtx|gtx|rx|ryzen|rayzn|core|snapdragon|iphone|redmi|note)\\s)(?:\\d{1,3}(?:[ .,]\\d{3})+|\\d{4,9})(?![\\p{L}\\p{N}]|\\s*(?:m\\s*a\\s*h|gb|mb|гб|hz|гц|x\\s*\\d))`,
      "giu"
    )
  );
  blank(word(CONTACT_KW, "giu"));
}

/** "iphone 17 dostavka yo'q": the name words up front are the title, not part of any attribute. */
function stripLeadingName(line: Line, names: Set<string>) {
  const lead = line.text.match(/^\s*(?:[\p{L}\p{N}']+[\s\-–]*)+/u)?.[0];
  if (!lead) return;
  let end = 0;
  for (const m of lead.matchAll(/[\p{L}\p{N}']+[\s\-–]*/gu)) {
    if (!names.has(m[0].replace(/[\s\-–]+$/, "").toLowerCase())) break;
    end = (m.index ?? 0) + m[0].length;
  }
  if (end) line.text = `${line.text.slice(0, lead.indexOf(lead.trimStart()))} \u0000 ${line.text.slice(end)}`;
}

/** Splits the raw message into lines/clauses without breaking numbers like "9,500,000" or size lists. */
function splitSegments(raw: string): string[] {
  return (
    normalizeApostrophes(raw)
      // "40, 41, 42" / "S, M, L" must stay one segment.
      .replace(re(`(?<![\\p{L}\\p{N}])(${SIZE_TOKEN})\\s*,\\s*(?=${SIZE_TOKEN}(?![\\p{L}\\p{N}]))`, "giu"), "$1/")
      .split(/[\n\r;•|]+|,(?!\d)|(?<!\d),|(?<=\p{L}{3})\.\s+|[!?]+\s*/u)
      .map((s) => s.replace(/^[\s\-–—*▪▫◾✅✔☑🔹🔸•]+/u, "").trim())
      .filter(Boolean)
  );
}

function nameTokens(productName: string | null | undefined): Set<string> {
  return new Set(
    normalizeApostrophes(productName ?? "")
      .toLowerCase()
      .split(/[^\p{L}\p{N}']+/u)
      .filter(Boolean)
  );
}

const NON_SPEC_LABEL = re(`^(?:nomi?|mahsulot\\p{L}*|model\\p{L}*|название|товар|name|${PRICE_KW}|eski\\s+narxi?|chegirma\\p{L}*|skidka|${CONTACT_KW}|telegram|username)$`);

/**
 * Parses every attribute the seller typed. Returns one entry per attribute,
 * already de-duplicated and in display order.
 */
export function parseSellerSpecs(raw: string | null | undefined, lang: Lang, options: ParseOptions = {}): SellerSpec[] {
  if (!raw?.trim()) return [];

  const specs: SellerSpec[] = [];
  const names = nameTokens(options.productName);
  const add: Add = (key, value, label, clause) => {
    const clean = tidy(value.replace(/\u0000/g, " "));
    if (!clean && key !== "note") return;
    const existing = specs.find((s) => s.key === key && (key !== "custom" || s.label?.toLowerCase() === label?.toLowerCase()) && key !== "note");
    if (existing) {
      const have = existing.value.toLowerCase();
      if (have.includes(clean.toLowerCase())) return;
      // A later message that only says "bor" never replaces real text; otherwise keep both facts.
      if (have === YES[lang]) existing.value = clean;
      else if (clean !== YES[lang]) existing.value = `${existing.value}, ${clean}`;
      return;
    }
    if (key === "note" && specs.some((s) => s.key === "note" && s.value.toLowerCase() === clean.toLowerCase())) return;
    specs.push({ key, value: clean, label, ...(clause ? { clause } : {}) });
  };

  for (const segment of splitSegments(raw)) {
    const line: Line = { text: segment };
    stripPriceAndContact(line);
    stripLeadingName(line, names);

    // "Label: value" / "Label - value" written by the seller.
    const pair = line.text.replace(/\u0000/g, " ").match(/^\s*(\p{L}[\p{L}\p{N}' ]{1,28}?)\s*(?::|=|\s[-–—]\s)\s*([^:]+?)\s*$/u);
    if (pair) {
      const label = tidy(pair[1]);
      const value = tidy(pair[2]);
      const otherKeyword = word(ANY_KEYWORD).test(value);
      if (value && !otherKeyword) {
        if (NON_SPEC_LABEL.test(label)) continue;
        const key = classifyLabel(label);
        // Only when the label is essentially just the keyword — "Ekran himoyasi: bor" stays the seller's own label.
        const bare = key && key !== "custom" && key !== "note" && label.split(/\s+/).length <= (key === "ram" || key === "gpu" || key === "delivery" || key === "battery" ? 2 : 1);
        if (bare && key === "delivery") add(key, presence(value, lang));
        else if (bare && key === "color") add(key, capitalize(value));
        else if (bare && key === "size") add(key, formatSizes(value));
        else if (bare && (key === "storage" || key === "ram")) add(word("ssd|hdd|nvme").test(label) ? "storage" : key, formatMemory(value, label));
        else if (bare) add(key, capitalize(presence(value, lang)));
        else add("custom", capitalize(presence(value, lang)), capitalize(label));
        continue;
      }
    }

    parseClause(line, add, lang);
    collectLeftover(line, add, names, specs);
  }

  return sortSpecs(specs);
}

function formatMemory(value: string, keyword: string): string {
  let text = tidy(value).replace(/(\d)\s*(gb|гб|tb|тб)(?![\p{L}])/giu, (_, n: string, u: string) => `${n} ${u.toUpperCase()}`);
  if (/^\d{2,4}$/.test(text) || /^\d{1,2}$/.test(text)) text = `${text} GB`;
  if (/^\d{1,2}\s*\/\s*\d{2,4}$/.test(text)) text = `${text} GB`;
  const drive = keyword.match(/ssd|hdd|nvme/i);
  if (drive && !/ssd|hdd|nvme/i.test(text)) text = `${text} ${drive[0].toUpperCase()}`;
  return text;
}

type Add = (key: SpecKey, value: string, label?: string, clause?: string) => void;

function parseClause(line: Line, add: Add, lang: Lang) {
  // --- warranty ---
  if (word(KW.warranty).test(line.text) || word("garantiyasiz|kafolatsiz").test(line.text)) {
    const without = take(line, word("garantiyasiz|kafolatsiz|без\\s*гаранти\\p{L}*|no\\s*warranty"));
    if (without) add("warranty", NO[lang]);
    else {
      const before = take(line, re(`(${DURATION})\\s*(?:lik\\s*)?(?:${KW.warranty})(?:\\s+(?:${YES_WORDS}))?`));
      const after = before ? null : take(line, re(`(?:${KW.warranty})\\s*[:\\-–]?\\s*(?:(?:${YES_WORDS})\\s*)?(${DURATION})(?:\\s+(?:${YES_WORDS})${E})?`));
      if (before || after) add("warranty", (before ?? after)![1]);
      else {
        const value = takeFreeValue(line, KW.warranty, 40);
        if (value !== null) add("warranty", presence(value, lang));
      }
    }
  }

  // --- battery ---
  const percent = "\\d{2,3}\\s*%";
  const mah = "\\d{4,5}\\s*(?:m\\s*a\\s*h|мач|мa·ч)";
  if (word(KW.battery).test(line.text)) {
    const keyword = `(?:${KW.battery})(?:\\s*(?:quvvati|sig'imi|holati|health|salomatligi))?`;
    const after = take(line, re(`${B}${keyword}\\s*[:\\-–]?\\s*(${percent}|${mah}|\\d{4,5}|\\d{2,3}(?![\\p{L}\\p{N}]))`));
    const before = after ? null : take(line, re(`(${percent}|${mah})\\s*${keyword}`));
    if (after) add("battery", /^\d{2,3}$/.test(after[1]) ? `${after[1]}%` : /^\d{4,5}$/.test(after[1]) ? `${after[1]} mAh` : after[1].replace(/\s+%/, "%"));
    else if (before) add("battery", before[1].replace(/\s+%/, "%"));
    else {
      const value = takeFreeValue(line, keyword, 40);
      if (value) add("battery", presence(value, lang));
    }
  }
  const bareMah = take(line, re(`(?<![\\p{N}])${mah}`));
  if (bareMah) add("battery", bareMah[0].replace(/\s*m\s*a\s*h/i, " mAh"));

  // --- graphics card and processor (before memory: "RTX 4050 6GB" is one thing) ---
  const gpu = take(line, word(GPU_MODELS));
  if (gpu) {
    take(line, word(KW.gpu));
    add("gpu", gpu[0].toUpperCase().replace(/GEFORCE/, "GeForce").replace(/SUPER/, "Super").replace(/\s*GB$/, " GB"));
  } else {
    const value = takeFreeValue(line, KW.gpu, 40);
    if (value) add("gpu", value.toUpperCase());
  }
  if (word(KW.cpu).test(line.text)) {
    const value = takeFreeValue(line, KW.cpu, 40);
    if (value) add("cpu", capitalize(value).replace(/(?<![\p{L}])amd(?![\p{L}])/giu, "AMD"));
  }
  const cpu = take(line, word(CPU_MODELS));
  if (cpu) add("cpu", capitalize(cpu[0]).replace(/(?<![\p{L}])amd(?![\p{L}])/giu, "AMD"));

  // --- memory ---
  const slash = take(line, re(`(?<![\\p{N}/])(\\d{1,2})\\s*/\\s*(64|128|256|512|1024)\\s*(${GB})?(?![\\p{N}/])`));
  if (slash) {
    take(line, word(`${KW.storage}|${KW.ram}`));
    add("storage", `${slash[1]}/${slash[2]} ${(slash[3] ?? "GB").toUpperCase()}`);
  }
  const ramKw = `(?:${KW.ram})`;
  const ramAfter = take(line, re(`${B}${ramKw}${E}\\s*[:\\-–]?\\s*(\\d{1,3})(?:\\s*(?:gb|гб))?(?![\\p{L}\\p{N}])`));
  const ramBefore = ramAfter ? null : take(line, re(`(?<![\\p{N}])(\\d{1,3})\\s*(?:gb|гб)\\s*${ramKw}${E}`));
  if (ramAfter || ramBefore) add("ram", `${(ramAfter ?? ramBefore)![1]} GB`);

  const drive = take(line, re(`${B}(ssd|hdd|nvme)${E}\\s*[:\\-–]?\\s*(\\d{1,4})\\s*(${GB})?(?![\\p{L}\\p{N}])`)) ?? null;
  if (drive) add("storage", `${drive[2]} ${(drive[3] ?? "GB").toUpperCase()} ${drive[1].toUpperCase()}`);
  const driveBefore = take(line, re(`(?<![\\p{N}])(\\d{1,4})\\s*(${GB})\\s*(ssd|hdd|nvme)${E}`));
  if (driveBefore) add("storage", `${driveBefore[1]} ${driveBefore[2].toUpperCase()} ${driveBefore[3].toUpperCase()}`);

  const storageKw = `(?:${KW.storage})`;
  const stAfter = take(line, re(`${B}${storageKw}${E}\\s*[:\\-–]?\\s*(\\d{1,4})\\s*(${GB})?(?![\\p{L}\\p{N}])`));
  const stBefore = stAfter ? null : take(line, re(`(?<![\\p{N}])(\\d{1,4})\\s*(${GB})\\s*${storageKw}${E}`));
  const st = stAfter ?? stBefore;
  if (st) add("storage", `${st[1]} ${(st[2] ?? "GB").toUpperCase()}`);

  // Bare "16gb 512gb" / "256gb": small is RAM only when a bigger one sits next to it.
  const hasStorage = Boolean(slash || drive || driveBefore || st);
  const bare = [...line.text.matchAll(re(`(?<![\\p{N}.,])(\\d{1,4})\\s*(${GB})(?![\\p{L}\\p{N}])`, "giu"))];
  if (bare.length) {
    const hasBig = hasStorage || bare.some((m) => Number(m[1]) >= 64 || /tb|тб/i.test(m[2]));
    for (const m of bare) {
      const isRam = hasBig && Number(m[1]) <= 48 && /gb|гб/i.test(m[2]);
      add(isRam ? "ram" : "storage", `${m[1]} ${m[2].toUpperCase()}`);
      take(line, re(`(?<![\\p{N}.,])${m[0]}`));
    }
  }

  // --- screen ---
  if (word(KW.screen).test(line.text)) {
    const value = takeFreeValue(line, KW.screen, 40);
    if (value) add("screen", value.replace(/(?<![\p{L}])(oled|amoled|ips|qled|4k|2k|hd|fhd)(?![\p{L}])/giu, (m) => m.toUpperCase()));
  }
  const screen = take(line, re(`(?<![\\p{L}\\p{N}])(?:${SCREEN_HINTS})(?:[\\s,]+(?:${SCREEN_HINTS}))*(?![\\p{L}])`));
  if (screen) add("screen", screen[0].replace(/(?<![\p{L}])(oled|amoled|ips|qled|4k|2k|fhd)(?![\p{L}])/giu, (m) => m.toUpperCase()));

  // --- size ---
  if (word(KW.size).test(line.text)) {
    const after = take(line, re(`${B}(?:${KW.size})${E}\\s*[:\\-–]?\\s*(${SIZE_LIST})(?![\\p{L}\\p{N}])(?:\\s*gacha)?`));
    const before = after ? null : take(line, re(`(?<![\\p{L}\\p{N}])(${SIZE_LIST})\\s*(?:-\\s*)?(?:${KW.size})${E}`));
    const match = after ?? before;
    if (match) {
      add("size", formatSizes(match[1]));
      take(line, word(`(?:${YES_WORDS})`));
    } else {
      const value = takeFreeValue(line, KW.size, 30);
      if (value) add("size", value);
    }
  }
  const letterSizes = take(line, /(?<![\p{L}\p{N}])(?:XXXL|XXL|XL|XS|S|M|L)(?:\s*[/\s-]\s*(?:XXXL|XXL|XL|XS|S|M|L))+(?![\p{L}\p{N}])/u);
  if (letterSizes) add("size", formatSizes(letterSizes[0]));

  // --- box / documents / set ---
  const hasBox = word(KW.box).test(line.text);
  const hasDocs = word(KW.documents).test(line.text);
  if (hasBox || hasDocs) {
    const key: SpecKey = hasBox && hasDocs ? "boxdocs" : hasBox ? "box" : "documents";
    const keyword = `(?:${KW.box}|${KW.documents})`;
    const joined = take(
      line,
      re(`${B}${keyword}(?:\\s*(?:va|,|\\+|-|и|and)?\\s*${keyword})*\\s*[:\\-–]?\\s*(${YES_WORDS}|${NO_WORDS}|to'liq)?(?![\\p{L}])`)
    );
    let value = joined?.[1] ?? "";
    if (!value) value = take(line, word(`${YES_WORDS}|${NO_WORDS}`))?.[0] ?? "";
    add(key, presence(value, lang));
  }
  if (word(KW.set).test(line.text)) {
    const value = takeFreeValue(line, KW.set, 60);
    if (value !== null) add("set", presence(value, lang));
  }

  // --- color ---
  const colors = [...line.text.matchAll(COLOR_GLOBAL)]
    .filter((m) => !describesPart(line.text.slice((m.index ?? 0) + m[0].length)))
    .map((m) => m[0]);
  if (colors.length) {
    // "rangi tabiiy titan" — keep any adjective the seller put between the keyword and the color.
    const lead = take(line, re(`${B}(?:${KW.color})${E}\\s*[:\\-–]?\\s*((?:\\p{L}+\\s+)?${COLOR_PHRASE})${E}`));
    if (lead) add("color", capitalize(lead[1]));
    for (const color of colors) {
      if (take(line, word(color.replace(/[.*+?^\${}()|[\]\\]/g, "\\$&")))) add("color", capitalize(color));
    }
    take(line, word(KW.color));
  } else if (word(KW.color).test(line.text)) {
    const value = takeFreeValue(line, KW.color, 30);
    if (value) add("color", capitalize(value.split(/\s+/).slice(0, 3).join(" ")));
  }

  // --- condition ---
  if (word(KW.condition).test(line.text)) {
    const value = takeFreeValue(line, KW.condition, 50);
    if (value) add("condition", capitalize(value));
  }

  // --- material ---
  if (word(KW.material).test(line.text)) {
    const value = takeFreeValue(line, KW.material, 40);
    if (value) add("material", capitalize(value));
  }
  const material = take(line, word(MATERIAL_WORDS));
  if (material) add("material", capitalize(material[0]));

  // --- delivery ---
  if (word(KW.delivery).test(line.text)) {
    const pieces = line.text.split("\u0000");
    const index = pieces.findIndex((p) => word(KW.delivery).test(p));
    const clause = tidy(pieces[index]);
    let value = tidy(clause.replace(word(`(?:${KW.delivery})(?:\\s+(?:xizmati|bilan))?`, "giu"), " "));
    const negated = word(`${NO_WORDS}|qilmaymiz|bermaymiz|yuborilmaydi|yo'qdir`).test(value);
    // "viloyatlarga ham bor" loses its meaning without "bor".
    if (!negated && !word("ham").test(value)) value = tidy(value.replace(word(`${YES_WORDS}|qilamiz|beramiz|qilinadi`, "giu"), " "));
    add("delivery", value ? presence(value, lang) : YES[lang], undefined, clause);
    pieces.splice(index, 1);
    line.text = pieces.join("\u0000");
  }
}

/** True when the color word is followed by a possessed noun ("kumush zanjiri", "qora tugmalari"). */
function describesPart(after: string): boolean {
  const next = after.match(/^\s+([\p{L}']+(?:si|ri|gi|ni|li|chi|ti))(?![\p{L}'])/u)?.[1];
  return Boolean(next) && !word(ANY_KEYWORD).test(next!) && !word(`${COLOR_PHRASE}|${CONDITION_WORDS}|yaxshi`).test(next!);
}

function formatSizes(value: string): string {
  const parts = value.trim().toUpperCase();
  if (/^[\dXSML]+(\s*[/\s]\s*[\dXSML]+)+$/.test(parts)) return parts.split(/\s*\/\s*|\s+/).join(", ");
  return parts.replace(/\s*[–—-]\s*/g, "-").replace(/\bDAN\b/g, "dan").replace(/\bVA\b/g, "va").replace(/\bGACHA\b/g, "gacha");
}

/**
 * Whatever no rule recognized is still something the seller wanted to say
 * ("Face ID ishlaydi") — keep it as its own line, in their words. A trailing
 * delivery detail ("viloyatlarga pochta orqali") joins the delivery line.
 */
function collectLeftover(line: Line, add: Add, names: Set<string>, specs: SellerSpec[]) {
  for (const piece of line.text.split("\u0000")) {
    const text = tidy(piece);
    if (!text) continue;

    // Condition written without "holati".
    if (re(`^(?:${CONDITION_WORDS})(?:\\s+holatda)?$`).test(text)) {
      add("condition", capitalize(text));
      continue;
    }

    if (word(DELIVERY_EXTRA).test(text) && specs.some((s) => s.key === "delivery")) {
      add("delivery", text);
      continue;
    }

    const meaningful = tidy(text.replace(FILLER, " ").replace(word(`${PRICE_KW}|${YES_WORDS}`, "giu"), " "));
    const words = meaningful.toLowerCase().split(/[^\p{L}\p{N}']+/u).filter(Boolean);
    // Nothing but the product's own name, numbers or filler — not an attribute.
    const unknown = words.filter((w) => !names.has(w) && !/^\d+$/.test(w) && !/^(nomi|nom|model|modeli)$/.test(w));
    if (unknown.length === 0 || meaningful.length < 3 || meaningful.length > 120) continue;
    // A clause that is mostly the product name ("qora nike air max sotiladi") carries no extra fact.
    if (words.some((w) => names.has(w)) && unknown.length <= 1) continue;

    add("note", capitalize(text));
  }
}

export function sortSpecs(specs: SellerSpec[]): SellerSpec[] {
  return [...specs].sort((a, b) => ORDER.indexOf(a.key) - ORDER.indexOf(b.key));
}

export interface StructuredSellerFields {
  colors?: string[];
  sizes?: string[];
  delivery?: string | null;
}

/**
 * Combines what was parsed from the raw text with the structured product
 * fields. A structured field wins when it says something the raw text does
 * not (the seller edited it later); otherwise the richer raw wording stays.
 */
export function applyStructuredFields(specs: SellerSpec[], fields: StructuredSellerFields, lang: Lang): SellerSpec[] {
  const result = [...specs];
  const set = (key: SpecKey, value: string) => {
    const index = result.findIndex((s) => s.key === key);
    if (index >= 0) result[index] = { key, value };
    else result.push({ key, value });
  };
  const current = (key: SpecKey) => normalizeApostrophes(result.find((s) => s.key === key)?.value ?? "").toLowerCase();

  const colors = (fields.colors ?? []).map((c) => c.trim()).filter(Boolean);
  if (colors.length && !colors.every((c) => current("color").includes(normalizeApostrophes(c).toLowerCase()))) {
    set("color", colors.join(", "));
  }

  const sizes = (fields.sizes ?? []).map((s) => s.trim()).filter(Boolean);
  if (sizes.length) {
    const shown = current("size");
    const range = shown.match(/(\d{2})\s*(?:-|dan)\s*(\d{2})/);
    const covered = (s: string) =>
      shown.split(/[^\p{L}\p{N}]+/u).includes(s.toLowerCase()) || Boolean(range && Number(s) >= Number(range[1]) && Number(s) <= Number(range[2]));
    if (!sizes.every(covered)) set("size", sizes.join(", "));
  }

  const delivery = fields.delivery?.trim();
  if (delivery) {
    const parsed = parseSellerSpecs(delivery, lang).find((s) => s.key === "delivery");
    // No delivery keyword means the seller typed just the detail ("Samarqand bo'ylab").
    const value = parsed?.value ?? delivery;
    const shown = current("delivery");
    if (!shown || !shown.includes(normalizeApostrophes(value).toLowerCase())) set("delivery", presence(value, lang));
  }

  return sortSpecs(result);
}

/** "emoji Label: value" — the one format every style uses for seller facts. */
export function formatSpecLine(spec: SellerSpec, lang: Lang): string {
  const emoji = spec.emoji ?? EMOJI[spec.key];
  if (spec.key === "note") return `${emoji} ${spec.value}`;
  const label = spec.key === "custom" ? spec.label : LABEL[spec.key][lang];
  return `${emoji} ${label}: ${spec.value}`;
}

// ---------------------------------------------------------------------------
// AI-extracted specs: accepted only when the seller's own text backs them up.
// ---------------------------------------------------------------------------

export interface AiSpec {
  emoji?: unknown;
  label?: unknown;
  value?: unknown;
}

function tokens(text: string): string[] {
  return normalizeApostrophes(text).toLowerCase().replace(/ё/g, "е").match(/\p{L}[\p{L}']*|\d+/gu) ?? [];
}

const UNIT_TOKENS = new Set(["gb", "tb", "гб", "тб", "mah", "hz", "гц"]);
const YES_NO_TOKENS = new Set(["bor", "yo'q", "yoq", "mavjud", "есть", "нет", "да", "yes", "no"]);
/** A bare "yes" from a known attribute only counts when the seller named that attribute. */
const NEEDS_KEYWORD = new Set<SpecKey>(["warranty", "box", "documents", "boxdocs", "delivery", "battery", "condition", "set", "ram", "storage"]);

function tokenIn(token: string, haystack: string[]): boolean {
  return haystack.some((h) => h === token || (token.length >= 4 && !/\d/.test(token) && h.startsWith(token)));
}

/**
 * True when one single clause of the seller's text contains everything the
 * fact claims — a number from one clause and a unit from another don't count.
 */
function isGrounded(label: string, value: string, key: SpecKey, raw: string): boolean {
  const valueTokens = tokens(value);
  if (valueTokens.length === 0) return false;
  const onlyYesNo = valueTokens.every((t) => YES_NO_TOKENS.has(t));
  const hasNumber = valueTokens.some((t) => /^\d+$/.test(t));

  return splitSegments(raw).some((segment) => {
    const source = tokens(segment);
    if (!valueTokens.every((t) => (hasNumber && UNIT_TOKENS.has(t)) || tokenIn(t, source))) return false;
    if (NEEDS_KEYWORD.has(key) && !mentionsAttribute(key, segment)) return false;
    // "Face ID: bor" needs "face id" to really be there.
    if (onlyYesNo && key === "custom" && !tokens(label).every((t) => tokenIn(t, source))) return false;
    return true;
  });
}

/**
 * Adds AI-extracted specs the deterministic parser didn't already capture.
 * The parser always wins; nothing is listed twice.
 */
export function mergeAiSpecs(
  parsed: SellerSpec[],
  aiSpecs: unknown,
  raw: string | null | undefined,
  options: ParseOptions & { price?: number | null } = {}
): SellerSpec[] {
  if (!raw?.trim() || !Array.isArray(aiSpecs)) return parsed;

  let result = [...parsed];
  const names = nameTokens(options.productName);

  for (const item of aiSpecs as AiSpec[]) {
    if (typeof item?.label !== "string" || typeof item?.value !== "string") continue;
    const label = tidy(item.label);
    const value = tidy(item.value);
    if (!label || !value || label.length > 30 || value.length > 60) continue;
    if (NON_SPEC_LABEL.test(normalizeApostrophes(label)) || /@|\+?998\d/.test(value)) continue;
    if (options.price && value.replace(/\D/g, "") === String(options.price)) continue;

    const known = classifyLabel(label);
    const key: SpecKey = known && label.split(/\s+/).length <= 2 ? known : "custom";
    if (!isGrounded(label, value, key, raw)) continue;

    const overlaps =
      key !== "custom" &&
      result.some(
        (s) => s.key === key || (s.key === "boxdocs" && (key === "box" || key === "documents")) || (key === "boxdocs" && (s.key === "box" || s.key === "documents"))
      );
    if (overlaps) continue;

    const valueTokens = tokens(value);
    if (valueTokens.every((t) => names.has(t))) continue;
    const distinctive = !valueTokens.every((t) => YES_NO_TOKENS.has(t));
    const listed = result.some((s) => s.key !== "note" && distinctive && valueTokens.every((t) => tokenIn(t, tokens(s.value))));
    if (listed) continue;

    // A labeled version replaces the unlabeled copy of the same clause — only if it keeps all of it.
    const combined = tokens(`${label} ${value}`);
    const touching = result.filter((s) => s.key === "note" && tokens(s.value).some((t) => combined.includes(t) && !YES_NO_TOKENS.has(t)));
    if (touching.some((s) => !tokens(s.value).every((t) => tokenIn(t, combined)))) continue;
    result = result.filter((s) => !touching.includes(s));

    const emoji = typeof item.emoji === "string" && /^\p{Extended_Pictographic}️?$/u.test(item.emoji) ? item.emoji : undefined;
    const shown = valueTokens.every((t) => YES_NO_TOKENS.has(t)) ? value.toLowerCase() : capitalize(value);
    result.push({ key, value: shown, label: capitalize(label), emoji: key === "custom" ? emoji : undefined });
  }

  return sortSpecs(result);
}
