import { MockAiProvider } from "./mock-provider";
import { AnthropicAiProvider } from "./anthropic-provider";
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
