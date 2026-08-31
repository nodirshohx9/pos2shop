"use client";

import { useActionState } from "react";
import { redeemLinkCode } from "@/app/onboarding/link/actions";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";

export function LinkCodeForm() {
  const [state, formAction, pending] = useActionState(redeemLinkCode, { error: null });

  return (
    <form action={formAction} className="flex flex-col gap-3">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="code">Ulanish kodi</Label>
        <Input id="code" name="code" placeholder="ABC123" maxLength={6} className="uppercase tracking-widest" required />
      </div>
      {state?.error && <p className="text-sm text-red-600">{state.error}</p>}
      <Button type="submit" disabled={pending}>
        {pending ? "Tekshirilmoqda..." : "Ulash"}
      </Button>
    </form>
  );
}
