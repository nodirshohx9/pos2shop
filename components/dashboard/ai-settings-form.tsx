"use client";

import { useActionState, useState } from "react";
import { saveAiSettingsAction, type SaveAiSettingsState } from "@/app/dashboard/settings/ai/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";

interface Status {
  textProvider: string;
  imageProvider: string;
  textConfigured: boolean;
  textKeySource: string;
  imageConfigured: boolean;
  imageKeySource: string;
}

const initialState: SaveAiSettingsState = { error: null, success: false };

export function AiSettingsForm({ status, encryptionConfigured }: { status: Status; encryptionConfigured: boolean }) {
  const [state, formAction, pending] = useActionState(saveAiSettingsAction, initialState);
  const [textProvider, setTextProvider] = useState(status.textProvider);
  const [imageProvider, setImageProvider] = useState(status.imageProvider);

  return (
    <form action={formAction} className="flex max-w-xl flex-col gap-6">
      {!encryptionConfigured && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-800">
          <code>APP_ENCRYPTION_KEY</code> isn&apos;t set — you can still choose providers, but API keys can&apos;t be
          saved to the database until it is. Run <code>openssl rand -hex 32</code> and add it to your environment.
        </div>
      )}

      <section className="flex flex-col gap-3 rounded-xl border border-neutral-200 p-4">
        <h2 className="text-sm font-semibold text-neutral-900">Text AI Provider</h2>
        <p className="text-xs text-neutral-500">Used for website copy and Telegram caption generation.</p>

        <div className="flex items-center gap-2">
          <Badge variant={status.textConfigured ? "success" : "secondary"}>
            {status.textConfigured ? `Configured ✅ (${status.textKeySource})` : "Not configured — using mock"}
          </Badge>
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="textProvider">Provider</Label>
          <Select id="textProvider" name="textProvider" value={textProvider} onChange={(e) => setTextProvider(e.target.value)}>
            <option value="mock">Mock (no API key, deterministic templates)</option>
            <option value="openai">OpenAI</option>
            <option value="anthropic">Anthropic</option>
            <option value="gemini">Gemini</option>
          </Select>
        </div>

        {textProvider !== "mock" && (
          <>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="textApiKey">API Key {status.textConfigured && "(leave blank to keep current)"}</Label>
              <Input id="textApiKey" name="textApiKey" type="password" placeholder="••••••••••••••" autoComplete="off" />
            </div>
            {status.textConfigured && (
              <label className="flex items-center gap-2 text-xs text-neutral-500">
                <input type="checkbox" name="clearTextKey" /> Remove saved key (fall back to .env / mock)
              </label>
            )}
          </>
        )}
      </section>

      <section className="flex flex-col gap-3 rounded-xl border border-neutral-200 p-4">
        <h2 className="text-sm font-semibold text-neutral-900">Image Provider</h2>
        <p className="text-xs text-neutral-500">Used for Telegram post preview images. Falls back to the built-in template renderer (no AI needed) when unset.</p>

        <div className="flex items-center gap-2">
          <Badge variant={status.imageConfigured ? "success" : "secondary"}>
            {status.imageConfigured ? `Configured ✅ (${status.imageKeySource})` : "Using template renderer"}
          </Badge>
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="imageProvider">Provider</Label>
          <Select id="imageProvider" name="imageProvider" value={imageProvider} onChange={(e) => setImageProvider(e.target.value)}>
            <option value="template">Template renderer (no AI, always available)</option>
            <option value="openai">OpenAI Images</option>
            <option value="gemini">Gemini (architecture ready, not yet implemented)</option>
            <option value="mock">Mock (always fall back to template)</option>
          </Select>
        </div>

        {(imageProvider === "openai" || imageProvider === "gemini") && (
          <>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="imageApiKey">API Key {status.imageConfigured && "(leave blank to keep current)"}</Label>
              <Input id="imageApiKey" name="imageApiKey" type="password" placeholder="••••••••••••••" autoComplete="off" />
            </div>
            {status.imageConfigured && (
              <label className="flex items-center gap-2 text-xs text-neutral-500">
                <input type="checkbox" name="clearImageKey" /> Remove saved key
              </label>
            )}
          </>
        )}
      </section>

      {state.error && <p className="text-sm text-red-600">{state.error}</p>}
      {state.success && <p className="text-sm text-green-700">Saved ✓</p>}

      <Button type="submit" disabled={pending}>
        {pending ? "Saving..." : "Save Settings"}
      </Button>
    </form>
  );
}
