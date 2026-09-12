import type { ResolvedAiConfig } from "./settings";
import { fetchWithTimeout } from "@/lib/fetch-with-timeout";

// No external AI call may wait forever — every fetch below is bounded by
// this. On timeout the fetch is aborted and rejects, so callers' existing
// try/catch (callTextAi, product-research.ts) fall back immediately instead
// of hanging. Overridable via env for testing; 15s default per spec.
const AI_TIMEOUT_MS = Number(process.env.AI_TIMEOUT_MS) || 12_000;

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
  const res = await fetchWithTimeout(
    "https://api.anthropic.com/v1/messages",
    {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": apiKey, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({
        model: process.env.ANTHROPIC_MODEL || "claude-sonnet-5",
        max_tokens: 1024,
        system,
        messages: [{ role: "user", content: user }],
      }),
    },
    AI_TIMEOUT_MS
  );
  if (!res.ok) throw new Error(`Anthropic ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const json = (await res.json()) as { content?: Array<{ type: string; text?: string }> };
  return json.content?.find((b) => b.type === "text")?.text ?? "";
}

async function callOpenAi(apiKey: string, system: string, user: string): Promise<string> {
  const res = await fetchWithTimeout(
    "https://api.openai.com/v1/chat/completions",
    {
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
    },
    AI_TIMEOUT_MS
  );
  if (!res.ok) throw new Error(`OpenAI ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const json = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
  return json.choices?.[0]?.message?.content ?? "";
}

export function geminiModel(): string {
  return process.env.GEMINI_TEXT_MODEL || "gemini-3.6-flash";
}

// A single product generation can trigger several Gemini calls (research's
// grounded + plain attempts, the caption, an internet photo search) within
// a few seconds — enough on its own to exhaust a tight free-tier per-minute
// quota. Once ANY call on a given key comes back 429, remember it for a
// short window and skip (not attempt-and-fail) every OTHER call ON THAT SAME
// KEY during that window — this doesn't get more quota, but it stops digging
// the hole deeper. Keyed per API key (not global) so that once the text and
// image steps use separate keys/quota pools, a 429 on one never blocks the
// other.
const QUOTA_BACKOFF_MS = 60_000;
const quotaBackoffUntil = new Map<string, number>();

function keyLabel(apiKey: string): string {
  return apiKey.length > 6 ? `...${apiKey.slice(-6)}` : "key";
}

export function assertNotInQuotaBackoff(apiKey: string, label: string) {
  const remainingMs = (quotaBackoffUntil.get(apiKey) ?? 0) - Date.now();
  if (remainingMs > 0) {
    throw new Error(`Gemini quota backoff active (${Math.ceil(remainingMs / 1000)}s left) — skipping ${label} instead of repeating a call that just failed on quota.`);
  }
}

export function noteGeminiResponse(apiKey: string, res: Response) {
  if (res.status === 429) {
    quotaBackoffUntil.set(apiKey, Date.now() + QUOTA_BACKOFF_MS);
    console.warn(`[ai] Gemini quota exceeded for key ${keyLabel(apiKey)} — backing off its calls for ${QUOTA_BACKOFF_MS / 1000}s.`);
  }
}

async function callGemini(apiKey: string, system: string, user: string): Promise<string> {
  assertNotInQuotaBackoff(apiKey, "caption generation");
  const model = geminiModel();
  const res = await fetchWithTimeout(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: "user", parts: [{ text: user }] }],
        // thinkingBudget: 0 (fully disabling "thinking") is REJECTED by this
        // model with a 400 INVALID_ARGUMENT — verified live. -1 ("dynamic",
        // the model decides its own budget) is the fastest setting that's
        // actually accepted; AI_TIMEOUT_MS + the mock-caption fallback above
        // absorb whatever extra latency that still costs.
        generationConfig: { responseMimeType: "application/json", thinkingConfig: { thinkingBudget: -1 } },
      }),
    },
    AI_TIMEOUT_MS
  );
  noteGeminiResponse(apiKey, res);
  if (!res.ok) throw new Error(`Gemini ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const json = (await res.json()) as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
  return json.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
}

/**
 * Minimal, cheap connectivity check for `npm run ai:check` — a tiny prompt
 * with a small output cap so it barely consumes any tokens. Never throws;
 * reports success/failure + latency + a safe (key-free) error message.
 */
export async function pingGemini(apiKey: string): Promise<{ ok: boolean; latencyMs: number; error?: string }> {
  const model = geminiModel();
  const start = Date.now();
  try {
    const res = await fetchWithTimeout(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: "Reply with exactly one word: OK" }] }],
          generationConfig: { maxOutputTokens: 5, thinkingConfig: { thinkingBudget: -1 } },
        }),
      },
      AI_TIMEOUT_MS
    );
    const latencyMs = Date.now() - start;
    if (!res.ok) {
      return { ok: false, latencyMs, error: `HTTP ${res.status}: ${(await res.text()).slice(0, 300)}` };
    }
    await res.json();
    return { ok: true, latencyMs };
  } catch (err) {
    return { ok: false, latencyMs: Date.now() - start, error: (err as Error).message };
  }
}

/**
 * Gemini call WITH Google Search grounding, for product research. Search
 * grounding is incompatible with Gemini's JSON response-mime-type, so this
 * asks for plain text and the caller treats the result as a short freeform
 * research note, not structured data. Throws on any failure (quota, tool
 * unsupported on this key/tier, network) — callers must catch this and fall
 * back to ungrounded research or skip research entirely; grounding is never
 * required for the bot to work.
 */
export async function callGeminiWithSearch(apiKey: string, prompt: string): Promise<string> {
  assertNotInQuotaBackoff(apiKey, "grounded search");
  const model = geminiModel();
  const res = await fetchWithTimeout(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        tools: [{ google_search: {} }],
        generationConfig: { thinkingConfig: { thinkingBudget: -1 } },
      }),
    },
    AI_TIMEOUT_MS
  );
  noteGeminiResponse(apiKey, res);
  if (!res.ok) throw new Error(`Gemini(search) ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const json = (await res.json()) as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
  return json.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
}

/** Plain (non-grounded) Gemini text call — used as the research fallback. */
export async function callGeminiPlain(apiKey: string, prompt: string): Promise<string> {
  assertNotInQuotaBackoff(apiKey, "plain research fallback");
  const model = geminiModel();
  const res = await fetchWithTimeout(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: { thinkingConfig: { thinkingBudget: -1 } },
      }),
    },
    AI_TIMEOUT_MS
  );
  noteGeminiResponse(apiKey, res);
  if (!res.ok) throw new Error(`Gemini ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const json = (await res.json()) as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
  return json.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
}

/** Strips a ```json fence if the model added one despite instructions not to. */
export function stripJsonFence(text: string): string {
  return text.replace(/^```json\s*/i, "").replace(/^```\s*/i, "").replace(/```\s*$/, "").trim();
}
