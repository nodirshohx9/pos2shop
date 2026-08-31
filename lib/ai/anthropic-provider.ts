import { EMPTY_PARSED_PRODUCT, type AiProvider, type ParsedProduct, type ParseResult } from "./types";
import { extractProduct, sanitizeAgainstSource } from "./extract";

const SYSTEM_PROMPT = `You extract structured product data from a Telegram sales-channel post caption.
The caption may be in Uzbek, Russian, or English, often mixed, and informal/abbreviated.

Return ONLY a JSON object with this exact shape (no markdown, no commentary):
{
  "name": string,
  "description": string | null,
  "price": number | null,
  "oldPrice": number | null,
  "currency": string | null,
  "sizes": string[],
  "colors": string[],
  "category": string | null,
  "deliveryAvailable": boolean,
  "deliveryInfo": string | null,
  "sellerContact": string | null
}

STRICT RULES — you must follow these exactly:
- NEVER invent or guess a price, size, color, delivery availability, material, stock status, or warranty that is not explicitly present in the text.
- If a fact is not stated, use null (or an empty array for sizes/colors, or false for deliveryAvailable).
- You MAY lightly clean up the product name and write a short, non-fabricated description using only details already in the text.
- Prices: extract the numeric value only (no currency symbols/thousand separators).
- Do not translate prices between currencies.
- Output valid JSON and nothing else.`;

function coerceParsedProduct(raw: unknown): ParsedProduct {
  if (!raw || typeof raw !== "object") return { ...EMPTY_PARSED_PRODUCT };
  const r = raw as Record<string, unknown>;
  return {
    name: typeof r.name === "string" ? r.name : "",
    description: typeof r.description === "string" ? r.description : null,
    price: typeof r.price === "number" ? r.price : null,
    oldPrice: typeof r.oldPrice === "number" ? r.oldPrice : null,
    currency: typeof r.currency === "string" ? r.currency : null,
    sizes: Array.isArray(r.sizes) ? r.sizes.filter((s) => typeof s === "string") : [],
    colors: Array.isArray(r.colors) ? r.colors.filter((c) => typeof c === "string") : [],
    category: typeof r.category === "string" ? r.category : null,
    deliveryAvailable: Boolean(r.deliveryAvailable),
    deliveryInfo: typeof r.deliveryInfo === "string" ? r.deliveryInfo : null,
    sellerContact: typeof r.sellerContact === "string" ? r.sellerContact : null,
  };
}

/**
 * Calls the Anthropic Messages API directly via fetch (no SDK dependency).
 * Output is always run through `sanitizeAgainstSource`, which strips any
 * fact-like field the model may have hallucinated — the model's output is
 * never trusted blindly.
 */
export class AnthropicAiProvider implements AiProvider {
  readonly name = "anthropic";

  constructor(
    private readonly apiKey: string,
    private readonly model = process.env.ANTHROPIC_MODEL || "claude-sonnet-5"
  ) {}

  async parseProduct(caption: string): Promise<ParseResult> {
    const warnings: string[] = [];

    try {
      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-api-key": this.apiKey,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model: this.model,
          max_tokens: 1024,
          system: SYSTEM_PROMPT,
          messages: [{ role: "user", content: caption }],
        }),
      });

      if (!res.ok) {
        const errText = await res.text().catch(() => "");
        throw new Error(`Anthropic API error ${res.status}: ${errText.slice(0, 300)}`);
      }

      const json = (await res.json()) as {
        content?: Array<{ type: string; text?: string }>;
      };
      const text = json.content?.find((b) => b.type === "text")?.text ?? "{}";

      let parsedJson: unknown;
      try {
        // Model sometimes wraps in a code fence despite instructions.
        const cleaned = text.replace(/^```json\s*/i, "").replace(/```\s*$/, "");
        parsedJson = JSON.parse(cleaned);
      } catch {
        warnings.push("AI response was not valid JSON; falling back to heuristic parser.");
        parsedJson = null;
      }

      const candidate = coerceParsedProduct(parsedJson);
      const { data, warnings: sanitizeWarnings } = sanitizeAgainstSource(candidate, caption);
      warnings.push(...sanitizeWarnings);

      return {
        data,
        provider: this.name,
        confidence: data.name && data.price !== null ? "high" : "medium",
        warnings,
      };
    } catch (err) {
      warnings.push(`Anthropic provider failed (${(err as Error).message}); used heuristic fallback only.`);
      const data = extractProduct(caption);
      return { data, provider: this.name, confidence: "low", warnings };
    }
  }
}
