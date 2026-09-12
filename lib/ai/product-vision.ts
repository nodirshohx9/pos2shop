import { getResolvedAiConfig } from "./settings";
import { assertNotInQuotaBackoff, geminiModel, noteGeminiResponse } from "./text-client";
import { fetchWithTimeout } from "@/lib/fetch-with-timeout";

const VISION_TIMEOUT_MS = Number(process.env.AI_TIMEOUT_MS) || 12_000;
const MAX_IMAGE_BYTES = 4 * 1024 * 1024; // keep the request small/fast

/**
 * A seller's typed name is often terse or a fragment of the real model
 * ("17", "17 promax") when the photo itself makes the exact product
 * obvious. Only worth a Gemini vision call for names that actually look
 * incomplete — a real product name (multiple real words) never triggers
 * this, so a normal post never pays for an extra AI call.
 */
export function looksLikeIncompleteName(name: string): boolean {
  const trimmed = name.trim();
  if (trimmed.length < 4) return true;
  return /^\d+\s*(pro\s*max|promax|pro|max|plus|ultra|mini|lite)?$/i.test(trimmed);
}

/**
 * Best-effort: asks Gemini (multimodal) to read the seller's own uploaded
 * photo and complete/confirm the product name — e.g. a photo of an iPhone
 * with the seller only typing "17 promax" should come back as "iPhone 17
 * Pro Max". Returns null on any failure, low confidence, or when Gemini
 * isn't configured — the caller always falls back to the seller's own
 * typed text, never blocks, never invents a name it isn't shown evidence
 * for in the photo.
 */
export async function identifyProductNameFromImage(imageUrl: string, hintName: string): Promise<string | null> {
  const start = Date.now();
  const config = await getResolvedAiConfig();
  if (config.textProvider !== "gemini" || !config.textApiKey) return null;

  try {
    assertNotInQuotaBackoff(config.textApiKey, "photo name lookup");
    const imgRes = await fetchWithTimeout(imageUrl, {}, VISION_TIMEOUT_MS);
    if (!imgRes.ok) return null;
    const buf = Buffer.from(await imgRes.arrayBuffer());
    if (buf.byteLength === 0 || buf.byteLength > MAX_IMAGE_BYTES) return null;
    const mimeType = imgRes.headers.get("content-type") || "image/jpeg";
    const base64 = buf.toString("base64");

    const prompt = `A seller is creating a sales post and typed this as the product name: "${hintName}".

Look at the attached photo. If you can confidently identify the FULL product name/model shown (brand + model + variant — e.g. "iPhone 17 Pro Max", "Nike Air Max 270"), reply with ONLY that full name.
If the seller's text already looks complete, reply with it unchanged.
If you are not confident about the exact model from the photo, reply with exactly: UNKNOWN
Output ONLY the product name or UNKNOWN — no explanation, no markdown, no punctuation.`;

    const model = geminiModel();
    const res = await fetchWithTimeout(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${config.textApiKey}`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: prompt }, { inline_data: { mime_type: mimeType, data: base64 } }] }],
          generationConfig: { thinkingConfig: { thinkingBudget: -1 }, maxOutputTokens: 30 },
        }),
      },
      VISION_TIMEOUT_MS
    );
    noteGeminiResponse(config.textApiKey, res);
    if (!res.ok) {
      console.warn(`[vision] Gemini image read failed (${res.status}), keeping the seller's own text +${Date.now() - start}ms`);
      return null;
    }
    const json = (await res.json()) as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
    const text = json.candidates?.[0]?.content?.parts
      ?.map((p) => p.text ?? "")
      .join("")
      .trim();

    if (!text || /^unknown$/i.test(text)) {
      console.log(`[vision] not confident enough, keeping the seller's own text +${Date.now() - start}ms`);
      return null;
    }
    console.log(`[vision] identified "${text}" from the photo +${Date.now() - start}ms`);
    return text.slice(0, 120);
  } catch (err) {
    console.error(`[vision] failed, keeping the seller's own text (+${Date.now() - start}ms):`, (err as Error).message);
    return null;
  }
}
