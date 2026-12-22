import { getResolvedAiConfig, type ResolvedAiConfig } from "./settings";
import { geminiGenerate, stripJsonFence, geminiModelChain } from "./text-client";
import { colorToEnglish } from "./seller-specs";
import { markSampleImage } from "./sample-image";
import { fetchImage, type FetchedImage } from "./remote-image";

/**
 * Finds a real photo of the seller's product when they didn't send one:
 * search (Serper Google Images, else Bing) -> download -> Gemini vision check
 * that it really is this model and color. An image that was not verified is
 * never used.
 */

// The whole search must stay well inside the webhook's 60s limit.
const TOTAL_TIMEOUT_MS = Number(process.env.IMAGE_SEARCH_TIMEOUT_MS) || 40_000;
const SEARCH_TIMEOUT_MS = 6_000;
const DOWNLOAD_TIMEOUT_MS = 5_000;
// A vision check on the free tier takes 7-10s, so give one attempt real room.
const VERIFY_ATTEMPT_TIMEOUT_MS = 20_000;
// Candidates are checked in parallel; the first (best-ranked) pass wins.
const MAX_VERIFIED = 4;
const MAX_DOWNLOADS = 10;
const MIN_SIDE = 400;

export interface ProductImageSearchInput {
  productName: string;
  color?: string | null;
  category?: string | null;
}

const GENERIC_WORDS = new Set(
  "telefon smartfon smartphone phone krossovka krossovkalar tufli botinka poyabzal shoes sneakers kiyim koylak ko'ylak kurtka palto futbolka shim dress jacket shirt pants noutbuk laptop kompyuter planshet quloqchin naushnik headphones monitor klaviatura sumka hamyon kamar soat bag wallet watch parfyum atir krem mebel divan stol stul yangi original new razmer size son dona pro max plus mini ultra lite".split(
    " "
  )
);

/** A specific model needs both a real name part and a number/code — never a bare "iphone" or "krossovka". */
export function hasSpecificModel(name: string): boolean {
  const words = name
    .toLowerCase()
    .replace(/\d+\s*(?:gb|tb|гб|%)/g, " ")
    .split(/[^\p{L}\p{N}'-]+/u)
    .filter((w) => w && !GENERIC_WORDS.has(w));
  const hasDigit = words.some((w) => /\d/.test(w));
  const hasLetters = words.some((w) => /\p{L}{2,}/u.test(w) || (/\p{L}/u.test(w) && /\d/.test(w)));
  return hasDigit && hasLetters;
}

interface Candidate {
  url: string;
  width?: number;
  height?: number;
}

async function searchSerper(query: string, apiKey: string): Promise<Candidate[]> {
  const res = await fetch("https://google.serper.dev/images", {
    method: "POST",
    headers: { "content-type": "application/json", "X-API-KEY": apiKey },
    body: JSON.stringify({ q: query, num: 10 }),
    signal: AbortSignal.timeout(SEARCH_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`Serper ${res.status}`);
  const json = (await res.json()) as { images?: Array<{ imageUrl?: string; imageWidth?: number; imageHeight?: number }> };
  return (json.images ?? []).flatMap((i) => (i.imageUrl ? [{ url: i.imageUrl, width: i.imageWidth, height: i.imageHeight }] : []));
}

/** Best effort only: Bing's HTML changes and sometimes blocks servers, so an empty result is normal. */
async function searchBing(query: string): Promise<Candidate[]> {
  const res = await fetch(`https://www.bing.com/images/search?q=${encodeURIComponent(query)}&form=HDRSC2`, {
    headers: {
      "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36",
      "accept-language": "en-US,en;q=0.9",
    },
    signal: AbortSignal.timeout(SEARCH_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`Bing ${res.status}`);
  const html = await res.text();
  return [...html.matchAll(/murl&quot;:&quot;(.*?)&quot;/g)].map((m) => ({ url: m[1].replace(/&amp;/g, "&") }));
}

async function searchCandidates(query: string): Promise<Candidate[]> {
  const serperKey = process.env.SERPER_API_KEY;
  if (serperKey) {
    try {
      const found = await searchSerper(query, serperKey);
      if (found.length) return found;
    } catch (err) {
      console.warn("[image-search] Serper failed, trying Bing:", (err as Error).message);
    }
  }
  try {
    return await searchBing(query);
  } catch (err) {
    console.warn("[image-search] Bing failed:", (err as Error).message);
    return [];
  }
}

/** Dedicated image key when configured (its own quota pool), else the text key. */
function visionKey(config: ResolvedAiConfig): string | null {
  if (config.imageProvider === "gemini" && config.imageApiKey) return config.imageApiKey;
  return config.textProvider === "gemini" ? config.textApiKey : null;
}

async function verifyImage(apiKey: string, image: FetchedImage, input: ProductImageSearchInput, timeoutMs: number): Promise<boolean> {
  const color = input.color ? colorToEnglish(input.color) : null;
  const prompt = `You are checking a photo for a shop listing.
Product: "${input.productName}"${color ? `, color: ${color} (seller wrote "${input.color}")` : ""}.

Reply with ONLY this JSON: {"exactModel": boolean, "exactColor": boolean, "cleanPhoto": boolean}
- exactModel: the photo clearly shows exactly this model, not a similar, older, newer or different variant. If you can't tell, false.
- exactColor: ${color ? "the product's main color is that color" : "true (no color was specified)"}.
- cleanPhoto: a clear photo of the product itself, with no watermark, shop logo, price, phone number or promotional text, not a collage or screenshot.`;

  const text = await geminiGenerate({
    apiKey,
    parts: [{ text: prompt }, { inline_data: { mime_type: image.mimeType, data: image.data.toString("base64") } }],
    json: true,
    timeoutMs: Math.min(VERIFY_ATTEMPT_TIMEOUT_MS, timeoutMs),
    // Lite first: the main model is often 503 on the free tier.
    models: [...geminiModelChain()].reverse(),
    totalTimeoutMs: timeoutMs,
    label: "photo check",
  });
  try {
    const verdict = JSON.parse(stripJsonFence(text)) as Record<string, unknown>;
    return verdict.exactModel === true && verdict.exactColor === true && verdict.cleanPhoto === true;
  } catch {
    return false;
  }
}

/** Returns a verified image URL (marked as a sample photo), or null. */
export async function findProductImageUrl(input: ProductImageSearchInput): Promise<string | null> {
  const start = Date.now();
  const deadline = start + TOTAL_TIMEOUT_MS;
  console.log(`[image-search] started for "${input.productName}"`);

  const apiKey = visionKey(await getResolvedAiConfig());
  if (!apiKey) {
    console.log("[image-search] skipped: no Gemini key, so no way to verify a photo");
    return null;
  }

  const query = [input.productName, input.color ? colorToEnglish(input.color) : null].filter(Boolean).join(" ");
  const candidates = (await searchCandidates(query)).filter(
    (c) => c.url.startsWith("https://") && !/\.(webp|gif|svg|avif)(\?|$)/i.test(c.url) && (c.width ?? MIN_SIDE) >= MIN_SIDE && (c.height ?? MIN_SIDE) >= MIN_SIDE
  );
  console.log(`[image-search] ${candidates.length} candidate(s) +${Date.now() - start}ms`);

  const downloaded = await Promise.all(
    candidates.slice(0, MAX_DOWNLOADS).map(async (candidate) => {
      const image = await fetchImage(candidate.url, Math.min(DOWNLOAD_TIMEOUT_MS, deadline - Date.now()));
      return image && image.width >= MIN_SIDE && image.height >= MIN_SIDE ? { url: candidate.url, image } : null;
    })
  );
  const usable = downloaded.filter((d) => d !== null).slice(0, MAX_VERIFIED);

  const verdicts = await Promise.allSettled(
    usable.map(({ image }) => verifyImage(apiKey, image, input, Math.max(1_000, deadline - Date.now())))
  );
  const passed = verdicts.findIndex((v) => v.status === "fulfilled" && v.value);
  if (passed >= 0) {
    console.log(`[image-search] verified candidate #${passed + 1} +${Date.now() - start}ms`);
    return markSampleImage(usable[passed].url);
  }
  // A check that failed (quota, outage) never counts as a pass: no unverified photos.
  const failed = verdicts.find((v) => v.status === "rejected");
  if (failed) console.warn("[image-search] some checks were unavailable:", String((failed as PromiseRejectedResult).reason?.message));
  const checked = usable.length;

  console.log(`[image-search] no verified photo (${checked} checked) +${Date.now() - start}ms`);
  return null;
}
