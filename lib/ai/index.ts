import { MockAiProvider } from "./mock-provider";
import { AnthropicAiProvider } from "./anthropic-provider";
import { extractProduct } from "./extract";
import type { AiProvider } from "./types";

export * from "./types";
export { extractProduct, sanitizeAgainstSource } from "./extract";

/**
 * Returns the configured AI provider. Falls back to the deterministic mock
 * parser whenever no API key is present, so the whole product pipeline works
 * out of the box with zero external credentials.
 */
export function getAiProvider(): AiProvider {
  const provider = (process.env.AI_PROVIDER || "mock").toLowerCase();

  if (provider === "anthropic" && process.env.ANTHROPIC_API_KEY) {
    return new AnthropicAiProvider(process.env.ANTHROPIC_API_KEY);
  }

  // OpenAI / Gemini providers can be added the same way:
  //   if (provider === "openai" && process.env.OPENAI_API_KEY) return new OpenAiProvider(...)
  //   if (provider === "gemini" && process.env.GEMINI_API_KEY) return new GeminiAiProvider(...)

  return new MockAiProvider();
}

export function isRealAiConfigured(): boolean {
  return (process.env.AI_PROVIDER || "mock").toLowerCase() === "anthropic" && Boolean(process.env.ANTHROPIC_API_KEY);
}

/**
 * True only when a real (network) AI call would actually be made for this
 * caption: a paid provider is configured AND the fast local parser couldn't
 * confidently get the two critical fields (name + price) on its own. Used
 * to decide whether to show a "⏳ Processing..." message before the slower
 * path, and by the ingestion pipeline to skip the network call entirely
 * when it isn't needed. Never true for the mock provider — that's already
 * instant and local.
 */
export function wouldUseRealAi(caption: string): boolean {
  if (!isRealAiConfigured()) return false;
  const local = extractProduct(caption);
  return !local.name || local.price === null;
}
