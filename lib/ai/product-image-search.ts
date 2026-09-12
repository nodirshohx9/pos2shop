import { getResolvedAiConfig } from "./settings";
import { callGeminiWithSearch } from "./text-client";
import { fetchWithTimeout } from "@/lib/fetch-with-timeout";

// Bounded like every other external step in the generation pipeline (see
// lib/telegram/post-generation.ts) — finding a reference photo must never
// hold up the post, and never block on a slow/hanging fetch.
const IMAGE_SEARCH_TIMEOUT_MS = Number(process.env.IMAGE_SEARCH_TIMEOUT_MS) || 8_000;
const IMAGE_URL_VALIDATE_TIMEOUT_MS = 5_000;

/**
 * Unlike lib/telegram/with-timeout.ts's withTimeout() (which resolves with a
 * fallback on EITHER a timeout OR a rejection — fine when the caller only
 * ever needs "give up and use a default"), this REJECTS on timeout instead
 * of silently swallowing it, so a real error (e.g. an invalid API key) still
 * reaches the caller's catch block with its actual message. Without this,
 * an auth failure was being logged as "no confident match", hiding the real
 * cause (a bad/expired GEMINI_API_KEY) behind what looked like normal
 * "couldn't find a photo" behavior.
 */
function raceTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error(`Timed out after ${ms}ms`)), ms)),
  ]);
}

export interface ProductImageSearchInput {
  productName: string;
  color?: string | null;
  category?: string | null;
}

function buildPrompt(input: ProductImageSearchInput): string {
  return `Find ONE real, direct, publicly loadable HTTPS image URL of an actual product photo for: "${input.productName}"${
    input.color ? ` in ${input.color}` : ""
  }${input.category ? ` (${input.category})` : ""}.

STRICT RULES:
- Reply with ONLY the raw URL, nothing else — no markdown, no explanation, no quotes.
- The URL must end in .jpg, .jpeg, .png, or .webp and must be an image file itself, not a webpage.
- Only give a URL if you are genuinely confident it depicts this exact product. If you cannot find one you're confident about, reply with exactly: NONE`;
}

const IMAGE_URL_PATTERN = /^https:\/\/\S+\.(jpg|jpeg|png|webp)(\?\S*)?$/i;

/** Confirms the URL is actually reachable and really is an image before we ever show it to a seller. */
async function isRealImage(url: string): Promise<boolean> {
  try {
    const res = await fetchWithTimeout(url, { method: "GET", headers: { range: "bytes=0-0" } }, IMAGE_URL_VALIDATE_TIMEOUT_MS);
    if (!res.ok && res.status !== 206) return false;
    const contentType = res.headers.get("content-type") ?? "";
    return contentType.startsWith("image/");
  } catch {
    return false;
  }
}

/**
 * Best-effort search for a real reference photo of a named product, for
 * sellers who want a photo in their post but didn't upload one themselves.
 * Uses Gemini with Google Search grounding (same mechanism as
 * lib/ai/product-research.ts) to name a candidate URL, then ACTUALLY
 * FETCHES it server-side to confirm it's a real, loadable image before
 * ever using it — a model naming a URL it isn't sure is real (a classic
 * hallucination failure mode) must never reach the seller as a broken or
 * unrelated image. Returns null on any failure, ambiguity, or low
 * confidence — the caller falls back to the plain template with no image,
 * exactly like every other optional AI step in this pipeline.
 */
export async function findProductImageUrl(input: ProductImageSearchInput): Promise<string | null> {
  const start = Date.now();
  console.log(`[image-search] started for "${input.productName}"`);

  // Uses the IMAGE key/provider slot (config.imageApiKey), not the text one —
  // deliberately a separate Gemini API key with its own quota pool, so
  // captions/research burning through the text key's free-tier quota never
  // stops photo search from working, and vice versa. Set IMAGE_PROVIDER=gemini
  // and GEMINI_IMAGE_API_KEY in .env.local (or via /dashboard/settings/ai) to
  // enable this with a dedicated key.
  const config = await getResolvedAiConfig();
  if (config.imageProvider !== "gemini" || !config.imageApiKey) {
    console.log(`[image-search] skipped (no dedicated Gemini image key configured) +${Date.now() - start}ms`);
    return null;
  }

  try {
    const raw = (await raceTimeout(callGeminiWithSearch(config.imageApiKey, buildPrompt(input)), IMAGE_SEARCH_TIMEOUT_MS)).trim();
    if (!raw || /^none\b/i.test(raw)) {
      console.log(`[image-search] no confident match +${Date.now() - start}ms`);
      return null;
    }

    // Take the first line only — models occasionally add stray whitespace
    // or a trailing newline despite the "URL only" instruction.
    const candidate = raw.split("\n")[0].trim().replace(/^["'<]+|["'>]+$/g, "");
    if (!IMAGE_URL_PATTERN.test(candidate)) {
      console.warn(`[image-search] model returned a non-URL/non-image response, ignoring: "${candidate.slice(0, 80)}"`);
      return null;
    }

    if (!(await isRealImage(candidate))) {
      console.warn(`[image-search] candidate URL failed validation (not reachable or not an image), discarding`);
      return null;
    }

    console.log(`[image-search] found a validated image +${Date.now() - start}ms`);
    return candidate;
  } catch (err) {
    console.error(`[image-search] failed, continuing without one (+${Date.now() - start}ms):`, (err as Error).message);
    return null;
  }
}
