import { redirect } from "next/navigation";
import { getMyShop } from "@/lib/dashboard-data";
import { DashboardSidebar } from "@/components/dashboard/sidebar";

export const dynamic = "force-dynamic";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const shop = await getMyShop();

  if (!shop) {
    redirect("/onboarding/link");
  }

  return (
    <div className="flex min-h-screen bg-neutral-50">
      <DashboardSidebar shopSlug={shop.slug} />
      <div className="flex-1 overflow-y-auto">
        <div className="mx-auto max-w-5xl px-6 py-8">{children}</div>
      </div>
    </div>
  );
}
