import type { ResolvedAiConfig } from "./settings";
import { fetchWithTimeout } from "@/lib/fetch-with-timeout";

// No external AI call may wait forever — every fetch below is bounded by
// this. On timeout the fetch is aborted and rejects, so callers' existing
// try/catch (callTextAi) fall back immediately instead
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

/** Used whenever the configured model is out of quota, overloaded, retired or too slow. */
const GEMINI_FALLBACK_MODEL = "gemini-3.5-flash-lite";

export function geminiModelChain(): string[] {
  return [...new Set([geminiModel(), GEMINI_FALLBACK_MODEL])];
}

// A 429 is remembered for that exact key+model pair only, so an exhausted
// quota on one model (or one key) never blocks the fallback model or another
// feature that runs on its own key.
const QUOTA_BACKOFF_MS = 60_000;
const quotaBackoffUntil = new Map<string, number>();

/** Statuses where another model is worth trying; anything else (bad key, bad request) fails the same way everywhere. */
const FALLBACK_STATUSES = new Set([404, 429, 500, 502, 503, 504]);

export type GeminiPart = { text: string } | { inline_data: { mime_type: string; data: string } };

export interface GeminiRequest {
  apiKey: string;
  parts: GeminiPart[];
  system?: string;
  /** Ask for an application/json response. */
  json?: boolean;
  /** Hard cap for one model attempt. */
  timeoutMs?: number;
  /** Hard cap for all attempts together. */
  totalTimeoutMs?: number;
  /** Used in logs only. */
  label: string;
  /** Model order to try; defaults to the configured model, then the fallback. */
  models?: string[];
}

// Optional primary provider: Experiential Labs, an OpenAI-compatible gateway
// with a free daily allowance. Active only when EXPERIENTIAL_API_KEY is set;
// any failure falls through to Gemini below. Its free plan stores and licenses
// de-identified request content, so sellers' phone numbers and @handles are
// removed before anything is sent — the model never needs them.
const EXPERIENTIAL_URL = "https://api.experientiallabs.ai/v1/chat/completions";

export function redactContacts(text: string): string {
  return text.replace(/@[A-Za-z0-9_]{4,32}/g, "[contact]").replace(/\+?998[\s-]?\d{2}[\s-]?\d{3}[\s-]?\d{2}[\s-]?\d{2}/g, "[phone]");
}

async function experientialGenerate(apiKey: string, request: GeminiRequest, timeoutMs: number): Promise<string> {
  const content = request.parts.map((p) =>
    "text" in p
      ? { type: "text", text: redactContacts(p.text) }
      : { type: "image_url", image_url: { url: `data:${p.inline_data.mime_type};base64,${p.inline_data.data}` } }
  );
  const res = await fetch(EXPERIENTIAL_URL, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      model: process.env.EXPERIENTIAL_MODEL || "gpt-6-luna",
      messages: [...(request.system ? [{ role: "system", content: request.system }] : []), { role: "user", content }],
      ...(request.json ? { response_format: { type: "json_object" } } : {}),
    }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`Experiential ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const body = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
  return body.choices?.[0]?.message?.content ?? "";
}

/**
 * The single place every Gemini call goes through: tries the configured
 * model, then GEMINI_FALLBACK_MODEL on 429/404/5xx/timeout. Throws when no
 * model produced text — callers fall back to their deterministic path.
 */
export async function geminiGenerate(request: GeminiRequest): Promise<string> {
  const { apiKey, parts, system, json, label } = request;
  const perAttemptMs = request.timeoutMs ?? AI_TIMEOUT_MS;
  const deadline = Date.now() + (request.totalTimeoutMs ?? perAttemptMs * 2);
  let lastError = "no model available";

  const experientialKey = process.env.EXPERIENTIAL_API_KEY;
  if (experientialKey) {
    try {
      const answer = await experientialGenerate(experientialKey, request, Math.min(perAttemptMs, deadline - Date.now()));
      if (answer.trim()) return answer;
    } catch (err) {
      console.warn(`[ai] ${label}: Experiential failed (${(err as Error).message.slice(0, 120)}), using Gemini`);
    }
  }

  for (const model of request.models ?? geminiModelChain()) {
    const backoffKey = `${apiKey}|${model}`;
    const backoffMs = (quotaBackoffUntil.get(backoffKey) ?? 0) - Date.now();
    if (backoffMs > 0) {
      lastError = `${model}: quota backoff (${Math.ceil(backoffMs / 1000)}s left)`;
      continue;
    }

    const remainingMs = deadline - Date.now();
    if (remainingMs < 1_000) break;

    try {
      // AbortSignal.timeout also bounds reading the body, not just the headers.
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: "POST",
          // Key in a header, not the URL, so it can never end up in an error message or a proxy log.
          headers: { "content-type": "application/json", "x-goog-api-key": apiKey },
          // No thinkingConfig: each model's own default is accepted by both,
          // while an explicit budget is model-specific (0 is a 400 on 3.6-flash).
          body: JSON.stringify({
            ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
            contents: [{ role: "user", parts }],
            ...(json ? { generationConfig: { responseMimeType: "application/json" } } : {}),
          }),
          signal: AbortSignal.timeout(Math.min(perAttemptMs, remainingMs)),
        }
      );

      if (!res.ok) {
        const message = `Gemini(${model}) ${res.status}: ${(await res.text()).slice(0, 300)}`;
        if (!FALLBACK_STATUSES.has(res.status)) throw new GeminiFatalError(message);
        if (res.status === 429) quotaBackoffUntil.set(backoffKey, Date.now() + QUOTA_BACKOFF_MS);
        lastError = message;
        console.warn(`[ai] ${label}: ${model} returned ${res.status}, trying the next model`);
        continue;
      }

      const body = (await res.json()) as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
      const text = body.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
      if (text.trim()) return text;
      lastError = `Gemini(${model}) returned an empty response`;
    } catch (err) {
      if (err instanceof GeminiFatalError) throw err;
      // Timeout or network failure.
      lastError = `Gemini(${model}): ${(err as Error).message}`;
      console.warn(`[ai] ${label}: ${model} failed (${(err as Error).message}), trying the next model`);
    }
  }

  throw new Error(lastError);
}

class GeminiFatalError extends Error {}

async function callGemini(apiKey: string, system: string, user: string): Promise<string> {
  // Worst case 24s for both models together, which keeps a whole generation under ~30s.
  return geminiGenerate({ apiKey, system, parts: [{ text: user }], json: true, totalTimeoutMs: 24_000, label: "text generation" });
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

/** Strips a ```json fence if the model added one despite instructions not to. */
export function stripJsonFence(text: string): string {
  return text.replace(/^```json\s*/i, "").replace(/^```\s*/i, "").replace(/```\s*$/, "").trim();
}
