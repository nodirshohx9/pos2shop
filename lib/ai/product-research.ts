import { getResolvedAiConfig } from "./settings";
import { callGeminiPlain, callGeminiWithSearch } from "./text-client";
import { extractSellerFacts, sanitizeMarketingList } from "./marketing-guardrails";
import { withTimeout } from "@/lib/telegram/with-timeout";
import type { Lang } from "@/lib/telegram/i18n";

// Research is entirely optional — it must never hold up the rest of
// generation. Each individual Gemini call already has its own 15s hard
// fetch timeout (lib/ai/text-client.ts); this is the tighter OVERALL budget
// for the research step (which may attempt grounded search, then fall back
// to a plain call) — whichever fires first, the caller always gets an
// answer (real facts, or an empty result) within this window.
const RESEARCH_TIMEOUT_MS = Number(process.env.RESEARCH_TIMEOUT_MS) || 6_000;

export interface ProductResearchInput {
  productName: string;
  color?: string | null;
  category?: string | null;
  language: Lang;
  /** Used only to gate which forbidden claims research facts get checked against. */
  sellerDescription?: string | null;
  sellerDelivery?: string | null;
}

export interface ProductResearchResult {
  facts: string[];
  ambiguous: boolean;
  candidates: string[];
  confidence: "low" | "medium" | "high";
  provider: "gemini-grounded" | "gemini-plain" | "mock" | "none";
}

const EMPTY_RESULT: ProductResearchResult = { facts: [], ambiguous: false, candidates: [], confidence: "low", provider: "none" };

const LANG_NAME: Record<Lang, string> = { uz: "Uzbek (Latin script)", ru: "Russian", en: "English" };

function buildPrompt(input: ProductResearchInput): string {
  return `You are researching a product for a Telegram sales post. The seller only gave you a name${input.color ? " and color" : ""} — nothing else.

Product name: "${input.productName}"
${input.color ? `Color: ${input.color}\n` : ""}${input.category ? `Category: ${input.category}\n` : ""}
Write 2-4 SHORT, general, publicly well-known facts about this product/model (its type, common use case, well-known characteristics) in ${LANG_NAME[input.language]}. One fact per line, no numbering, no bullet characters.

STRICT RULES:
- Only include facts you are genuinely confident about. If you don't recognize this product with confidence, respond with exactly: NONE
- If the name could plausibly refer to multiple different real products, respond with exactly: AMBIGUOUS: option one | option two | option three
- NEVER state or imply: stock/availability, authenticity ("original"/"genuine"), warranty, free delivery, exact price, discount, country of manufacture, or an exact technical spec you are not certain of.
- Do not copy sentences from any source verbatim — summarize in your own words.
- Output ONLY the facts (or NONE, or the AMBIGUOUS line) — no preamble, no markdown.`;
}

function parseResponse(text: string): { facts: string[]; ambiguous: boolean; candidates: string[] } {
  const trimmed = text.trim();
  if (!trimmed || /^none\b/i.test(trimmed)) return { facts: [], ambiguous: false, candidates: [] };

  const ambiguousMatch = trimmed.match(/^ambiguous:\s*(.+)$/i);
  if (ambiguousMatch) {
    const candidates = ambiguousMatch[1].split("|").map((c) => c.trim()).filter(Boolean);
    return { facts: [], ambiguous: true, candidates };
  }

  const facts = trimmed
    .split("\n")
    .map((l) => l.replace(/^[-*•\d.)\s]+/, "").trim())
    .filter((l) => l.length > 0 && l.length < 200);

  return { facts, ambiguous: false, candidates: [] };
}

class MockProductResearchProvider {
  readonly name = "mock" as const;
  async research(): Promise<ProductResearchResult> {
    return { ...EMPTY_RESULT, provider: "mock" };
  }
}

class GeminiProductResearchProvider {
  readonly name = "gemini" as const;
  constructor(private readonly apiKey: string) {}

  async research(input: ProductResearchInput): Promise<ProductResearchResult> {
    const prompt = buildPrompt(input);

    // Try grounded (Google Search) research first — this is the "internet
    // research" the product asks for. Any failure (quota, tool not enabled
    // for this key/tier, network) falls back to a plain Gemini call using
    // only the info already given; we never fabricate a "search result".
    let raw: string | null = null;
    let provider: ProductResearchResult["provider"] = "none";
    try {
      raw = await callGeminiWithSearch(this.apiKey, prompt);
      provider = "gemini-grounded";
    } catch (err) {
      const message = (err as Error).message;
      // A quota/rate-limit failure means the plain fallback is going to
      // fail the exact same way — retrying it only burns another request
      // (or, once backed off, is a wasted call anyway) instead of freeing
      // up quota for something that matters more this generation (the
      // caption, or a seller-requested photo search).
      if (/429|quota|backoff/i.test(message)) {
        console.warn("[research] skipping plain-Gemini fallback — grounded search hit quota/rate-limit:", message);
        return { ...EMPTY_RESULT, provider: "none" };
      }
      console.warn("[research] grounded search unavailable, falling back to plain Gemini:", message);
      try {
        raw = await callGeminiPlain(this.apiKey, prompt);
        provider = "gemini-plain";
      } catch (err2) {
        console.error("[research] Gemini fallback also failed:", (err2 as Error).message);
        return { ...EMPTY_RESULT, provider: "none" };
      }
    }

    const { facts, ambiguous, candidates } = parseResponse(raw ?? "");

    // Guardrail: even research-derived facts must not assert anything the
    // seller didn't back up (warranty/authenticity/origin/delivery).
    const sellerFacts = extractSellerFacts([input.sellerDescription, input.sellerDelivery]);
    const sanitized = sanitizeMarketingList(facts, sellerFacts);

    return {
      facts: sanitized.items,
      ambiguous,
      candidates,
      confidence: sanitized.items.length > 0 ? "medium" : "low",
      provider,
    };
  }
}

export async function researchProduct(input: ProductResearchInput): Promise<ProductResearchResult> {
  const start = Date.now();
  console.log(`[research] started for "${input.productName}"`);
  const config = await getResolvedAiConfig();

  const provider =
    config.textProvider === "gemini" && config.textApiKey
      ? new GeminiProductResearchProvider(config.textApiKey)
      : new MockProductResearchProvider();

  try {
    // Race against the overall research budget — if the provider hasn't
    // answered by then, proceed with no research at all rather than block
    // the whole product post on it. Research is optional; a seller's post
    // must never wait on it.
    const result = await withTimeout(provider.research(input), RESEARCH_TIMEOUT_MS, null);
    if (result === null) {
      console.warn(`[research] timed out after ${RESEARCH_TIMEOUT_MS}ms, continuing without research +${Date.now() - start}ms`);
      return { ...EMPTY_RESULT, provider: "none" };
    }
    console.log(
      `[research] completed (provider=${result.provider}, facts=${result.facts.length}, ambiguous=${result.ambiguous}) +${Date.now() - start}ms`
    );
    return result;
  } catch (err) {
    console.error(`[research] unexpected failure, continuing without research (+${Date.now() - start}ms):`, (err as Error).message);
    return { ...EMPTY_RESULT, provider: "none" };
  }
}
