"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { canUseTheme } from "@/lib/plans";
import type { ShopTheme } from "@/types";

export interface UpdateShopSettingsInput {
  shopId: string;
  name: string;
  description: string | null;
  category: string | null;
  theme: ShopTheme;
  telegramUsername: string | null;
  orderUrl: string | null;
  logoUrl: string | null;
}

export async function updateShopSettings(input: UpdateShopSettingsInput) {
  const supabase = await createClient();

  const { data: shop } = await supabase.from("shops").select("plan").eq("id", input.shopId).single();
  if (shop && !canUseTheme(shop.plan, input.theme)) {
    throw new Error(`The "${input.theme}" theme requires a paid plan.`);
  }

  const { error } = await supabase
    .from("shops")
    .update({
      name: input.name,
      description: input.description,
      category: input.category,
      theme: input.theme,
      telegram_username: input.telegramUsername,
      order_url: input.orderUrl,
      logo_url: input.logoUrl,
    })
    .eq("id", input.shopId);

  if (error) throw new Error(error.message);
  revalidatePath("/dashboard/settings");
  revalidatePath("/dashboard");
}
