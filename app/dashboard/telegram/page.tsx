import { getMyShop } from "@/lib/dashboard-data";
import { createClient } from "@/lib/supabase/server";
import { TelegramConnect } from "@/components/dashboard/telegram-connect";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export default async function TelegramPage() {
  const shop = await getMyShop();
  if (!shop) return null;

  const botUsername = process.env.TELEGRAM_BOT_USERNAME || "Post2ShopBot";

  const supabase = await createClient();
  const { data: channel } = await supabase
    .from("telegram_channels")
    .select("*")
    .eq("shop_id", shop.id)
    .eq("status", "active")
    .maybeSingle();

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold">Telegram Integration</h1>
        <p className="text-sm text-neutral-500">
          Connect your sales channel so new posts automatically become products. Day-to-day, you don&apos;t need this
          page at all — the bot itself walks you through connecting a channel via @{botUsername} → &quot;📢 Connect my
          Telegram channel&quot;. Use this page only if your shop was created through the web Website Builder.
        </p>
      </div>

      <TelegramConnect channel={channel} botUsername={botUsername} />

      <Card>
        <CardHeader>
          <CardTitle>Known limitations</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-2 text-sm text-neutral-600">
          <p>• The Telegram Bot API cannot read a channel&apos;s history from before the bot joined.</p>
          <p>
            • To import older posts, open them in Telegram and use &quot;Forward&quot; to send them to
            @{botUsername} directly — the bot will ask you to confirm before importing.
          </p>
          <p>
            • If Telegram doesn&apos;t report a post as deleted, the product won&apos;t disappear automatically — hide or
            delete it via /products in the bot, or from the Products page here.
          </p>
          <p>• Editing a channel post updates the matching product automatically, if Telegram sends the edit event.</p>
        </CardContent>
      </Card>
    </div>
  );
}
