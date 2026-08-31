"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export async function redeemLinkCode(
  _prevState: { error: string | null },
  formData: FormData
): Promise<{ error: string | null }> {
  const code = String(formData.get("code") || "").trim().toUpperCase();
  if (!code) return { error: "Kod kiriting." };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Avval tizimga kiring." };

  const admin = createAdminClient();
  const { data: codeRow } = await admin
    .from("shop_link_codes")
    .select("id, shop_id, used, expires_at")
    .eq("code", code)
    .maybeSingle();

  if (!codeRow) return { error: "Kod topilmadi." };
  if (codeRow.used) return { error: "Bu kod allaqachon ishlatilgan." };
  if (new Date(codeRow.expires_at) < new Date()) return { error: "Kod muddati tugagan. Botdan /link buyrug'i bilan yangi kod oling." };

  const { data: alreadyLinked } = await admin.from("shops").select("id, user_id").eq("id", codeRow.shop_id).single();
  if (alreadyLinked?.user_id && alreadyLinked.user_id !== user.id) {
    return { error: "Bu do'kon boshqa hisobga ulangan." };
  }

  await admin.from("shops").update({ user_id: user.id }).eq("id", codeRow.shop_id);
  await admin.from("shop_link_codes").update({ used: true }).eq("id", codeRow.id);

  redirect("/dashboard");
}
