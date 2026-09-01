import type { ResolvedAiConfig } from "./settings";

/**
 * Thin, provider-agnostic "ask for text" client used by both the website
 * copy generator and the Telegram caption generator. Each provider is a
 * plain fetch call (no SDK dependencies, matching the existing
 * lib/ai/anthropic-provider.ts pattern). Returns null on any failure or
 * when the resolved provider is "mock" — callers fall back to their own
 * deterministic template in that case.
 */
export async function callTextAi(config: ResolvedAiConfig, systemPrompt: string, userPrompt: string): Promise<string | null> {
  if (config.textProvider === "mock" || !config.textApiKey) return null;

  try {
    if (config.textProvider === "anthropic") return await callAnthropic(config.textApiKey, systemPrompt, userPrompt);
    if (config.textProvider === "openai") return await callOpenAi(config.textApiKey, systemPrompt, userPrompt);
    if (config.textProvider === "gemini") return await callGemini(config.textApiKey, systemPrompt, userPrompt);
  } catch (err) {
    console.error(`[ai] ${config.textProvider} text call failed:`, (err as Error).message);
    return null;
  }
  return null;
}

async function callAnthropic(apiKey: string, system: string, user: string): Promise<string> {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": apiKey, "anthropic-version": "2023-06-01" },
    body: JSON.stringify({
      model: process.env.ANTHROPIC_MODEL || "claude-sonnet-5",
      max_tokens: 1024,
      system,
      messages: [{ role: "user", content: user }],
    }),
  });
  if (!res.ok) throw new Error(`Anthropic ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const json = (await res.json()) as { content?: Array<{ type: string; text?: string }> };
  return json.content?.find((b) => b.type === "text")?.text ?? "";
}

async function callOpenAi(apiKey: string, system: string, user: string): Promise<string> {
  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      model: process.env.OPENAI_TEXT_MODEL || "gpt-4o-mini",
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
      response_format: { type: "json_object" },
    }),
  });
  if (!res.ok) throw new Error(`OpenAI ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const json = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
  return json.choices?.[0]?.message?.content ?? "";
}

async function callGemini(apiKey: string, system: string, user: string): Promise<string> {
  const model = process.env.GEMINI_TEXT_MODEL || "gemini-2.0-flash";
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: "user", parts: [{ text: user }] }],
      generationConfig: { responseMimeType: "application/json" },
    }),
  });
  if (!res.ok) throw new Error(`Gemini ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const json = (await res.json()) as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
  return json.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
}

/** Strips a ```json fence if the model added one despite instructions not to. */
export function stripJsonFence(text: string): string {
  return text.replace(/^```json\s*/i, "").replace(/^```\s*/i, "").replace(/```\s*$/, "").trim();
}
