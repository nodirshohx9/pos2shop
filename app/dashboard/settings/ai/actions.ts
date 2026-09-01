"use server";

import { revalidatePath } from "next/cache";
import { getMyProfile } from "@/lib/dashboard-data";
import { saveAiSettings } from "@/lib/ai/settings";
import { isEncryptionConfigured } from "@/lib/ai/crypto";
import type { ImageAiProvider, TextAiProvider } from "@/types";

export interface SaveAiSettingsState {
  error: string | null;
  success: boolean;
}

async function requireAdmin() {
  const profile = await getMyProfile();
  if (!profile?.is_admin) throw new Error("Admin access required.");
}

export async function saveAiSettingsAction(_prev: SaveAiSettingsState, formData: FormData): Promise<SaveAiSettingsState> {
  try {
    await requireAdmin();

    const textProvider = String(formData.get("textProvider") || "mock") as TextAiProvider;
    const imageProvider = String(formData.get("imageProvider") || "template") as ImageAiProvider;
    const textApiKey = String(formData.get("textApiKey") || "").trim();
    const imageApiKey = String(formData.get("imageApiKey") || "").trim();
    const clearTextKey = formData.get("clearTextKey") === "on";
    const clearImageKey = formData.get("clearImageKey") === "on";

    if ((textApiKey || imageApiKey) && !isEncryptionConfigured()) {
      return { error: "APP_ENCRYPTION_KEY is not set on the server — cannot store API keys. Generate one with `openssl rand -hex 32` and add it to your environment first.", success: false };
    }

    await saveAiSettings({
      textProvider,
      textApiKey: textApiKey || null,
      imageProvider,
      imageApiKey: imageApiKey || null,
      clearTextKey,
      clearImageKey,
    });

    revalidatePath("/dashboard/settings/ai");
    return { error: null, success: true };
  } catch (err) {
    return { error: (err as Error).message, success: false };
  }
}
