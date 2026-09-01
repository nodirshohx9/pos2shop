import Link from "next/link";
import { Button } from "@/components/ui/button";

// Reads TELEGRAM_BOT_USERNAME at request time instead of baking it into a
// static build — otherwise `npm start` would keep serving whatever
// username was set at the last `npm run build`, even after .env changes.
export const dynamic = "force-dynamic";

export default function Home() {
  const botUsername = process.env.TELEGRAM_BOT_USERNAME || "Post2ShopBot";
  const telegramUrl = `https://t.me/${botUsername}`;

  return (
    <div className="flex min-h-screen flex-col bg-white text-neutral-900">
      <header className="border-b border-neutral-200">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4">
          <span className="text-lg font-bold tracking-tight">Post2Shop</span>
          <nav className="flex items-center gap-4 text-sm">
            <Link href="/dashboard" className="text-neutral-500 hover:text-neutral-900">
              Dashboard
            </Link>
            <Link href={telegramUrl} target="_blank">
              <Button size="sm">🤖 Open Telegram Bot</Button>
            </Link>
          </nav>
        </div>
      </header>

      <main className="flex-1">
        <section className="mx-auto max-w-3xl px-6 py-20 text-center">
          <p className="mb-4 text-sm font-medium uppercase tracking-widest text-neutral-400">One product, two outputs</p>
          <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">
            Turn one product into a website
            <br />
            or a premium Telegram post.
          </h1>
          <p className="mx-auto mt-6 max-w-xl text-neutral-500">
            Upload a photo, add the product details, and let AI prepare the rest — a professional product page, a
            ready-to-publish Telegram channel post, or both.
          </p>
          <div className="mt-8 flex justify-center">
            <Link href="/create/website">
              <Button size="lg">Create Your First Product</Button>
            </Link>
          </div>
          <p className="mt-3 text-xs text-neutral-400">
            or{" "}
            <Link href={telegramUrl} target="_blank" className="underline">
              open the Telegram bot
            </Link>{" "}
            and create it there instead.
          </p>
        </section>

        {/* Two primary services */}
        <section className="border-t border-neutral-200 bg-neutral-50 py-16">
          <div className="mx-auto grid max-w-4xl gap-6 px-6 sm:grid-cols-2">
            <Link
              href="/create/website"
              className="flex flex-col gap-3 rounded-2xl border border-neutral-200 bg-white p-8 transition-shadow hover:shadow-lg"
            >
              <span className="text-3xl">🌐</span>
              <h2 className="text-lg font-semibold">Create Product Website</h2>
              <p className="text-sm text-neutral-500">
                A professional product page with an AI-written headline, description, features, and FAQ —
                published at your shop&apos;s URL.
              </p>
              <span className="mt-2 text-sm font-medium text-neutral-900">Get started →</span>
            </Link>
            <Link
              href="/create/telegram"
              className="flex flex-col gap-3 rounded-2xl border border-neutral-200 bg-white p-8 transition-shadow hover:shadow-lg"
            >
              <span className="text-3xl">📢</span>
              <h2 className="text-lg font-semibold">Create Telegram Post</h2>
              <p className="text-sm text-neutral-500">
                A premium-looking caption + preview image, ready to publish straight to your connected Telegram
                channel.
              </p>
              <span className="mt-2 text-sm font-medium text-neutral-900">Get started →</span>
            </Link>
          </div>
        </section>

        {/* Visual example: one product -> two outputs */}
        <section id="how-it-works" className="py-20">
          <div className="mx-auto max-w-5xl px-6">
            <h2 className="text-center text-2xl font-semibold">One product in, two outputs out</h2>
            <div className="mt-10 grid items-center gap-6 sm:grid-cols-[1fr_auto_1fr_auto_1fr]">
              <ExampleCard>
                <div className="flex aspect-square items-center justify-center rounded-lg bg-neutral-100 text-4xl">👟</div>
                <p className="mt-3 font-semibold">Nike Air Max</p>
                <p className="text-sm text-neutral-500">750 000 UZS</p>
              </ExampleCard>

              <Arrow />

              <ExampleCard accent="Website">
                <div className="flex aspect-square flex-col justify-end gap-1 rounded-lg bg-gradient-to-t from-neutral-900 to-neutral-700 p-3 text-white">
                  <p className="text-xs uppercase tracking-wide opacity-70">Nike House</p>
                  <p className="font-semibold">Nike Air Max</p>
                  <p className="text-sm">750 000 UZS</p>
                </div>
                <p className="mt-3 text-sm text-neutral-500">Professional product page</p>
              </ExampleCard>

              <Arrow />

              <ExampleCard accent="Telegram">
                <div className="flex aspect-square flex-col justify-between rounded-lg bg-gradient-to-br from-neutral-900 to-neutral-700 p-3 text-white">
                  <p className="text-sm font-semibold">🔥 NIKE AIR MAX</p>
                  <div>
                    <p className="text-xs opacity-80">📏 40 / 41 / 42 / 43</p>
                    <p className="text-sm font-semibold">💰 750 000 so&apos;m</p>
                  </div>
                </div>
                <p className="mt-3 text-sm text-neutral-500">Premium Telegram post</p>
              </ExampleCard>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-neutral-200 py-8 text-center text-xs text-neutral-400">
        Post2Shop — an MVP. Built with Next.js, Supabase, and the Telegram Bot API.
      </footer>
    </div>
  );
}

function ExampleCard({ children, accent }: { children: React.ReactNode; accent?: string }) {
  return (
    <div className="rounded-xl border border-neutral-200 p-4 text-center">
      {accent && <p className="mb-2 text-xs font-medium uppercase tracking-wide text-neutral-400">{accent}</p>}
      {children}
    </div>
  );
}

function Arrow() {
  return <div className="hidden justify-center text-2xl text-neutral-300 sm:flex">→</div>;
}
