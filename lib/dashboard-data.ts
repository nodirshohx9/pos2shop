import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import type { Shop } from "@/types";

export const getAuthUser = cache(async () => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user;
});

/** The single shop owned by the signed-in dashboard user (MVP: one shop per account). */
export const getMyShop = cache(async (): Promise<Shop | null> => {
  const user = await getAuthUser();
  if (!user) return null;
  const supabase = await createClient();
  const { data } = await supabase.from("shops").select("*").eq("user_id", user.id).maybeSingle();
  return data as Shop | null;
});

export const getMyProfile = cache(async () => {
  const user = await getAuthUser();
  if (!user) return null;
  const supabase = await createClient();
  const { data } = await supabase.from("profiles").select("*").eq("id", user.id).maybeSingle();
  return data;
});
