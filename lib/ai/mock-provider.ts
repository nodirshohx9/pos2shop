import { extractProduct } from "./extract";
import type { AiProvider, ParseResult } from "./types";

/**
 * Zero-dependency provider used whenever no AI API key is configured.
 * Pure regex/heuristic extraction — deterministic and safe by construction
 * (it can only report what's textually present, never invent facts).
 */
export class MockAiProvider implements AiProvider {
  readonly name = "mock";

  async parseProduct(caption: string): Promise<ParseResult> {
    const data = extractProduct(caption);
    const warnings: string[] = [];
    if (!data.name) warnings.push("Could not determine a product name.");
    if (data.price === null) warnings.push("Could not determine a price.");

    return {
      data,
      provider: this.name,
      confidence: data.name && data.price !== null ? "medium" : "low",
      warnings,
    };
  }
}
