import { notFound } from "next/navigation";
import Link from "next/link";
import { getMyShop } from "@/lib/dashboard-data";
import { createClient } from "@/lib/supabase/server";
import { generateTelegramPost } from "@/lib/telegram/post-generation";
import { TelegramPostPreview } from "@/components/dashboard/telegram-post-preview";
import type { Product, TelegramChannel, TelegramPost } from "@/types";

export const dynamic = "force-dynamic";

export default async function ProductTelegramPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const shop = await getMyShop();
  if (!shop) return null;

  const supabase = await createClient();
  const { data: product } = await supabase.from("products").select("*, product_images(*)").eq("id", id).eq("shop_id", shop.id).maybeSingle();
  if (!product) notFound();

  let { data: post } = await supabase
    .from("telegram_posts")
    .select("*")
    .eq("product_id", id)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!post) {
    const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
    post = await generateTelegramPost(supabase, product as Product, "premium", "uz", appUrl);
  }

  const { data: channels } = await supabase.from("telegram_channels").select("*").eq("shop_id", shop.id).eq("status", "active");

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Link href="/dashboard/products" className="text-sm text-neutral-400 hover:underline">
          ← Products
        </Link>
        <h1 className="mt-1 text-2xl font-semibold">{product.name} — Telegram Post</h1>
      </div>

      <TelegramPostPreview productId={id} post={post as TelegramPost} channels={(channels ?? []) as TelegramChannel[]} />
    </div>
  );
}
