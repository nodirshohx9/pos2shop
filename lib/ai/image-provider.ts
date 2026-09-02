import { getResolvedAiConfig } from "./settings";
import { buildPreviewCardUrl } from "@/lib/preview/preview-url";
import { fetchWithTimeout } from "@/lib/fetch-with-timeout";
import { withTimeout } from "@/lib/telegram/with-timeout";
import type { TelegramPostStyle } from "@/types";

// Preview image generation must never hang the whole post: each AI image
// provider's own fetch is bounded by this, and getImageForTelegramPost()
// below additionally races the WHOLE provider attempt (including its own
// internal retries/fallback logic) against the same budget, so a stuck
// provider can never delay the fast, always-available template renderer.
const IMAGE_TIMEOUT_MS = Number(process.env.IMAGE_TIMEOUT_MS) || 10_000;

export interface ImageGenInput {
  productImageUrl: string | null;
  productName: string;
  brandName: string | null;
  price: number | null;
  oldPrice: number | null;
  currency: string;
  style: TelegramPostStyle;
}

export interface ImageProvider {
  readonly name: string;
  /** Returns a URL to use as the post's preview image, or null to fall back. */
  generate(input: ImageGenInput, appUrl: string): Promise<string | null>;
}

/**
 * SYSTEM A — the always-available template renderer (see
 * lib/preview/render-card.tsx). No AI, no network dependency, instant,
 * free. Every other provider falls back to this on failure/absence.
 */
export class TemplateRendererProvider implements ImageProvider {
  readonly name = "template";
  async generate(input: ImageGenInput, appUrl: string): Promise<string> {
    return buildPreviewCardUrl(appUrl, {
      name: input.productName,
      price: input.price,
      oldPrice: input.oldPrice,
      currency: input.currency,
      brand: input.brandName,
      image: input.productImageUrl,
      style: input.style,
    });
  }
}

export class MockImageProvider implements ImageProvider {
  readonly name = "mock";
  async generate(): Promise<null> {
    return null; // Always defers to the template renderer.
  }
}

/**
 * SYSTEM B (example) — OpenAI image generation. Note: this uses the
 * text-to-image `images/generations` endpoint (a prompt describing the
 * product), not the `images/edits` endpoint, so it does NOT literally edit
 * the seller's uploaded photo pixel-for-pixel yet — true product-preserving
 * editing would call `images/edits` with the source image as multipart
 * input. This is here as the wired-up example of the SYSTEM B architecture;
 * swap the implementation once you've picked a real editing workflow.
 * Any failure (including "not configured") falls back to SYSTEM A.
 */
export class OpenAiImageProvider implements ImageProvider {
  readonly name = "openai";
  constructor(private readonly apiKey: string) {}

  async generate(input: ImageGenInput): Promise<string | null> {
    try {
      const prompt = `Professional e-commerce product photo background for "${input.productName}"${
        input.brandName ? ` by ${input.brandName}` : ""
      }, clean studio lighting, ${input.style.replace("_", " ")} style, no text, no watermark.`;

      const res = await fetchWithTimeout(
        "https://api.openai.com/v1/images/generations",
        {
          method: "POST",
          headers: { "content-type": "application/json", authorization: `Bearer ${this.apiKey}` },
          body: JSON.stringify({ model: "gpt-image-1", prompt, size: "1024x1536", n: 1 }),
        },
        IMAGE_TIMEOUT_MS
      );
      if (!res.ok) throw new Error(`OpenAI images ${res.status}`);
      const json = (await res.json()) as { data?: Array<{ url?: string; b64_json?: string }> };
      const url = json.data?.[0]?.url;
      return url ?? null;
    } catch (err) {
      console.error("[ai-image] OpenAI provider failed, falling back to template:", (err as Error).message);
      return null;
    }
  }
}

/** Architecture placeholder — wire up Gemini's image API here when ready. */
export class GeminiImageProvider implements ImageProvider {
  readonly name = "gemini";
  constructor(private readonly apiKey: string) {}
  async generate(): Promise<string | null> {
    console.warn("[ai-image] Gemini image provider not implemented yet — falling back to template.");
    void this.apiKey;
    return null;
  }
}

/**
 * Resolves the configured image provider and generates the preview image
 * URL, always falling back to the template renderer (SYSTEM A) on any
 * failure or when no image AI is configured — this call never fails.
 */
export async function getImageForTelegramPost(input: ImageGenInput, appUrl: string): Promise<{ url: string; provider: string }> {
  const config = await getResolvedAiConfig();
  const template = new TemplateRendererProvider();

  let provider: ImageProvider = template;
  if (config.imageProvider === "openai" && config.imageApiKey) provider = new OpenAiImageProvider(config.imageApiKey);
  else if (config.imageProvider === "gemini" && config.imageApiKey) provider = new GeminiImageProvider(config.imageApiKey);
  else if (config.imageProvider === "mock") provider = new MockImageProvider();

  // Belt-and-suspenders: even though each provider's own fetch is bounded
  // (see IMAGE_TIMEOUT_MS above), race the whole attempt too, so a provider
  // that hangs for some other reason (e.g. stuck awaiting a slow DB read
  // inside its own generate()) still can't delay the post past this budget
  // — the always-available template renderer takes over instead.
  const url = await withTimeout(
    provider.generate(input, appUrl).catch((err) => {
      console.error(`[preview] ${provider.name} image provider failed:`, (err as Error).message);
      return null;
    }),
    IMAGE_TIMEOUT_MS,
    null
  );
  if (url) return { url, provider: provider.name };

  if (provider !== template) console.warn(`[preview] falling back to template renderer (${provider.name} unavailable/timed out)`);
  const fallbackUrl = await template.generate(input, appUrl);
  return { url: fallbackUrl, provider: "template" };
}
