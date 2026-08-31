"use client";

import { useActionState } from "react";
import { redeemLinkCode } from "./actions";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";

export default function LinkShopPage() {
  const [state, formAction, pending] = useActionState(redeemLinkCode, { error: null });

  return (
    <div className="flex min-h-screen items-center justify-center bg-neutral-50 px-4">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>Do&apos;koningizni ulang</CardTitle>
          <CardDescription>
            Do&apos;kon Telegram bot orqali yaratiladi. Dashboardga ulash uchun botga <code>/link</code> buyrug&apos;ini
            yuboring va olingan kodni shu yerga kiriting.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <ol className="list-decimal space-y-1 pl-5 text-sm text-neutral-600">
            <li>
              Telegram&apos;da <strong>@{process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME || "Post2ShopBot"}</strong> botini
              oching
            </li>
            <li>
              Hali do&apos;kon yaratmagan bo&apos;lsangiz <code>/start</code>, yaratgan bo&apos;lsangiz <code>/link</code>{" "}
              yozing
            </li>
            <li>Botdan kelgan 6 xonali kodni pastga kiriting</li>
          </ol>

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
        </CardContent>
      </Card>
    </div>
  );
}
