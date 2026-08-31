"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { toSlug } from "@/lib/slug";
import type { ShopTheme } from "@/types";

export interface CreateShopState {
  error: string | null;
}

export async function createShopFromWeb(_prevState: CreateShopState, formData: FormData): Promise<CreateShopState> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Avval tizimga kiring." };

  const name = String(formData.get("name") || "").trim();
  const slugInput = String(formData.get("slug") || "").trim();
  const category = String(formData.get("category") || "").trim() || null;
  const theme = (String(formData.get("theme") || "minimal").trim() || "minimal") as ShopTheme;

  if (name.length < 2) return { error: "Do'kon nomi kamida 2 belgidan iborat bo'lishi kerak." };

  const slug = toSlug(slugInput || name);
  const { data: existing } = await supabase.from("shops").select("id").eq("slug", slug).maybeSingle();
  if (existing) return { error: `"${slug}" manzili band. Boshqa slug tanlang.` };

  const { data: shop, error } = await supabase
    .from("shops")
    .insert({ user_id: user.id, name, slug, category, theme })
    .select("id")
    .single();

  if (error || !shop) return { error: error?.message ?? "Xatolik yuz berdi." };

  redirect("/dashboard");
}
