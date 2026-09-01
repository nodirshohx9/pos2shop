import { getAuthUser, getMyProfile } from "@/lib/dashboard-data";
import { getAiSettingsStatus } from "@/lib/ai/settings";
import { isEncryptionConfigured } from "@/lib/ai/crypto";
import { AiSettingsForm } from "@/components/dashboard/ai-settings-form";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function AiSettingsPage() {
  const user = await getAuthUser();
  if (!user) redirect("/login?next=/dashboard/settings/ai");

  const profile = await getMyProfile();
  if (!profile?.is_admin) {
    return (
      <div className="mx-auto max-w-lg px-4 py-24 text-center">
        <h1 className="text-xl font-semibold">Access denied</h1>
        <p className="mt-2 text-sm text-neutral-500">
          AI provider settings are platform-owner only. Set <code>is_admin = true</code> on your profiles row in
          Supabase to access this page (same flag used by <code>/admin</code>).
        </p>
      </div>
    );
  }

  const status = await getAiSettingsStatus();

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold">AI Settings</h1>
        <p className="text-sm text-neutral-500">
          Connect the AI providers used for website copy, Telegram captions, and preview images. Keys are encrypted
          at rest and never shown again after saving — the app still works fully in mock mode with nothing
          configured here.
        </p>
      </div>

      <AiSettingsForm status={status} encryptionConfigured={isEncryptionConfigured()} />
    </div>
  );
}
