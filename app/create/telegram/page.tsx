import { redirect } from "next/navigation";
import { getAuthUser } from "@/lib/dashboard-data";
import { ProductForm } from "@/components/create/product-form";

export const dynamic = "force-dynamic";

export default async function CreateTelegramPage() {
  const user = await getAuthUser();
  if (!user) redirect("/login?next=/create/telegram");

  return (
    <div className="mx-auto max-w-2xl px-4 py-10">
      <h1 className="text-2xl font-semibold">Create a premium Telegram post</h1>
      <p className="mt-1 text-sm text-neutral-500">
        Upload a photo, add the product details, and get a ready-to-publish Telegram channel post — caption +
        preview image — that you can send straight to your connected channel.
      </p>
      <div className="mt-6">
        <ProductForm primaryOutput="telegram" />
      </div>
    </div>
  );
}
