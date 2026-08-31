"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { randomCode } from "@/lib/slug";
import { getMyShop } from "@/lib/dashboard-data";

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
  const { error } = await supabase.from("telegram_channels").update({ status: "disconnected" }).eq("id", channelId);
  if (error) throw new Error(error.message);
  revalidatePath("/dashboard/telegram");
}
