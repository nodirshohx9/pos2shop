"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { randomCode } from "@/lib/slug";
import { getMyShop } from "@/lib/dashboard-data";
import { invalidateChannelShop, invalidateShopBasics } from "@/lib/telegram/cache";

export async function generateConnectCode(): Promise<{ code: string } | { error: string }> {
  const shop = await getMyShop();
  if (!shop) return { error: "No shop found." };

  const code = randomCode(6);
  const admin = createAdminClient();
  await admin.from("channel_connect_codes").insert({
    shop_id: shop.id,
    code,
    expires_at: new Date(Date.now() + 1000 * 60 * 60 * 24).toISOString(),
  });

  revalidatePath("/dashboard/telegram");
  return { code };
}

export async function disconnectChannel(channelId: string) {
  const supabase = await createClient();
  const { data: channel } = await supabase
    .from("telegram_channels")
    .select("telegram_channel_id, shop_id")
    .eq("id", channelId)
    .maybeSingle();

  const { error } = await supabase.from("telegram_channels").update({ status: "disconnected" }).eq("id", channelId);
  if (error) throw new Error(error.message);

  // Bot-side in-memory caches (lib/telegram/cache.ts) are short-TTL, but
  // invalidate immediately so a disconnected channel doesn't keep accepting
  // posts for the rest of the cache window on a long-running instance.
  if (channel) {
    invalidateChannelShop(channel.telegram_channel_id);
    invalidateShopBasics(channel.shop_id);
  }

  revalidatePath("/dashboard/telegram");
}
