import Link from "next/link";
import { createAdminClient } from "@/lib/supabase/admin";
import { MockImportForm } from "@/components/dev/mock-import-form";

export const dynamic = "force-dynamic";

export default async function MockTelegramPage() {
  if (process.env.NODE_ENV === "production") {
    return (
      <div className="mx-auto max-w-lg px-4 py-20 text-center text-neutral-500">
        The mock Telegram importer is only available in development.
      </div>
    );
  }

  const db = createAdminClient();
  const { data: shops } = await db.from("shops").select("id, name, slug").order("created_at", { ascending: false });

  return (
    <div className="mx-auto max-w-2xl px-4 py-10">
      <h1 className="text-2xl font-semibold">Mock Telegram importer</h1>
      <p className="mt-1 text-sm text-neutral-500">
        Simulate a new Telegram channel post without a real bot token. Paste a caption like a seller would post, and the
        same parsing pipeline used by the production webhook will run against it.
      </p>

      <div className="mt-6">
        <MockImportForm shops={shops ?? []} />
      </div>

      {(shops ?? []).length > 0 && (
        <p className="mt-6 text-sm text-neutral-400">
          View the result at{" "}
          <Link href={`/shop/${shops![0].slug}`} className="underline">
            /shop/{shops![0].slug}
          </Link>
        </p>
      )}
    </div>
  );
}
