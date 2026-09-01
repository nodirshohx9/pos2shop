import { redirect } from "next/navigation";
import { getAuthUser } from "@/lib/dashboard-data";
import { ProductForm } from "@/components/create/product-form";

export const dynamic = "force-dynamic";

export default async function CreateWebsitePage() {
  const user = await getAuthUser();
  if (!user) redirect("/login?next=/create/website");

  return (
    <div className="mx-auto max-w-2xl px-4 py-10">
      <h1 className="text-2xl font-semibold">Create your product website</h1>
      <p className="mt-1 text-sm text-neutral-500">
        Upload a photo, add the product details, and let AI prepare a strong headline, description, features, and
        FAQ for your product page. Nothing is invented — AI only writes around what you provide.
      </p>
      <div className="mt-6">
        <ProductForm primaryOutput="website" />
      </div>
    </div>
  );
}
