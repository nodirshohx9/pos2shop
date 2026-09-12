import { createAdminClient } from "@/lib/supabase/admin";
import { decryptSecret, encryptSecret } from "./crypto";
import type { AiProviderSettings, ImageAiProvider, TextAiProvider } from "@/types";

export interface ResolvedAiConfig {
  textProvider: TextAiProvider;
  textApiKey: string | null;
  imageProvider: ImageAiProvider;
  imageApiKey: string | null;
  /** Where each key came from — shown in the admin UI, never the key itself. */
  textKeySource: "database" | "env" | "none";
  imageKeySource: "database" | "env" | "none";
}

/**
 * Resolves the active AI configuration: database settings (encrypted,
 * owner-configured via /dashboard/settings/ai) take priority; falls back to
 * .env.local for local development; falls back to mock/template if neither
 * is configured. Server-only — the decrypted keys never leave this module
 * except to be handed directly to a provider's own fetch call.
 */
export async function getResolvedAiConfig(): Promise<ResolvedAiConfig> {
  let row: AiProviderSettings | null = null;
  try {
    const db = createAdminClient();
    const { data } = await db.from("ai_provider_settings").select("*").eq("id", true).maybeSingle();
    row = data as AiProviderSettings | null;
  } catch {
    // Supabase not configured / unreachable — fall through to env/mock.
  }

  let textProvider: TextAiProvider = (row?.text_provider as TextAiProvider) || (process.env.AI_PROVIDER as TextAiProvider) || "mock";
  let textApiKey: string | null = null;
  let textKeySource: ResolvedAiConfig["textKeySource"] = "none";

  if (row?.text_api_key_encrypted) {
    try {
      textApiKey = decryptSecret(row.text_api_key_encrypted);
      textKeySource = "database";
    } catch {
      textApiKey = null;
    }
  }
  if (!textApiKey) {
    const envKey = envKeyFor(textProvider);
    if (envKey) {
      textApiKey = envKey;
      textKeySource = "env";
    }
  }
  if (!textApiKey && textProvider !== "mock") textProvider = "mock";

  let imageProvider: ImageAiProvider =
    (row?.image_provider as ImageAiProvider) || (process.env.IMAGE_PROVIDER as ImageAiProvider) || "template";
  let imageApiKey: string | null = null;
  let imageKeySource: ResolvedAiConfig["imageKeySource"] = "none";

  if (row?.image_api_key_encrypted) {
    try {
      imageApiKey = decryptSecret(row.image_api_key_encrypted);
      imageKeySource = "database";
    } catch {
      imageApiKey = null;
    }
  }
  if (!imageApiKey && (imageProvider === "openai" || imageProvider === "gemini")) {
    const envKey = envKeyFor(imageProvider, "image");
    if (envKey) {
      imageApiKey = envKey;
      imageKeySource = "env";
    }
  }
  if (!imageApiKey && imageProvider !== "template" && imageProvider !== "mock") imageProvider = "template";

  return { textProvider, textApiKey, imageProvider, imageApiKey, textKeySource, imageKeySource };
}

/**
 * `purpose: "image"` lets the image-preparation steps (internet product
 * photo search, future image generation) run on their own dedicated key —
 * GEMINI_IMAGE_API_KEY / OPENAI_IMAGE_API_KEY — so their quota is completely
 * separate from text generation (captions, research). Falls back to the
 * shared text key when no dedicated image key is set, so existing setups
 * with only one key keep working exactly as before.
 */
function envKeyFor(provider: string, purpose: "text" | "image" = "text"): string | null {
  if (provider === "openai") {
    return (purpose === "image" ? process.env.OPENAI_IMAGE_API_KEY : null) || process.env.OPENAI_API_KEY || null;
  }
  if (provider === "anthropic") return process.env.ANTHROPIC_API_KEY || null;
  if (provider === "gemini") {
    return (purpose === "image" ? process.env.GEMINI_IMAGE_API_KEY : null) || process.env.GEMINI_API_KEY || null;
  }
  return null;
}

export interface SaveAiSettingsInput {
  textProvider: TextAiProvider;
  textApiKey: string | null; // null/empty = don't change; pass "" explicitly handled by caller if clearing
  imageProvider: ImageAiProvider;
  imageApiKey: string | null;
  clearTextKey?: boolean;
  clearImageKey?: boolean;
}

/** Admin-only. Encrypts keys before storing; never returns them. */
export async function saveAiSettings(input: SaveAiSettingsInput): Promise<void> {
  const db = createAdminClient();

  const patch: Record<string, unknown> = {
    id: true,
    text_provider: input.textProvider,
    image_provider: input.imageProvider,
    updated_at: new Date().toISOString(),
  };

  if (input.clearTextKey) patch.text_api_key_encrypted = null;
  else if (input.textApiKey) patch.text_api_key_encrypted = encryptSecret(input.textApiKey);

  if (input.clearImageKey) patch.image_api_key_encrypted = null;
  else if (input.imageApiKey) patch.image_api_key_encrypted = encryptSecret(input.imageApiKey);

  const { error } = await db.from("ai_provider_settings").upsert(patch, { onConflict: "id" });
  if (error) throw new Error(error.message);
}

/** For the settings UI: never returns the actual keys, only whether each is configured and from where. */
export async function getAiSettingsStatus() {
  const config = await getResolvedAiConfig();
  const db = createAdminClient();
  const { data: row } = await db.from("ai_provider_settings").select("text_provider, image_provider, text_api_key_encrypted, image_api_key_encrypted").eq("id", true).maybeSingle();

  return {
    textProvider: (row?.text_provider as TextAiProvider) || "mock",
    imageProvider: (row?.image_provider as ImageAiProvider) || "template",
    textConfigured: config.textKeySource !== "none",
    textKeySource: config.textKeySource,
    imageConfigured: config.imageKeySource !== "none",
    imageKeySource: config.imageKeySource,
  };
}
