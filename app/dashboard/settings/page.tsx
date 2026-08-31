import { getMyShop } from "@/lib/dashboard-data";
import { SettingsForm } from "@/components/dashboard/settings-form";

export default async function SettingsPage() {
  const shop = await getMyShop();
  if (!shop) return null;

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">Settings</h1>
      <SettingsForm shop={shop} />
    </div>
  );
}
