import { redirect } from "next/navigation";
import Link from "next/link";
import { getAuthUser, getMyProfile } from "@/lib/dashboard-data";

export const dynamic = "force-dynamic";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await getAuthUser();
  if (!user) redirect("/login?next=/admin");

  const profile = await getMyProfile();
  if (!profile?.is_admin) {
    return (
      <div className="mx-auto max-w-lg px-4 py-24 text-center">
        <h1 className="text-xl font-semibold">Access denied</h1>
        <p className="mt-2 text-sm text-neutral-500">
          Your account isn&apos;t an admin. Set <code>is_admin = true</code> on your profiles row in Supabase to access
          this panel (see README &quot;Admin panel&quot;).
        </p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-neutral-50">
      <header className="border-b border-neutral-200 bg-white px-6 py-4">
        <div className="mx-auto flex max-w-5xl items-center justify-between">
          <Link href="/admin" className="font-bold">
            Post2Shop Admin
          </Link>
          <Link href="/dashboard" className="text-sm text-neutral-500 hover:underline">
            ← Back to dashboard
          </Link>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-6 py-8">{children}</main>
    </div>
  );
}
