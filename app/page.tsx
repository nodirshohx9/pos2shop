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
              <Button size="sm">Open Telegram bot</Button>
            </Link>
          </nav>
        </div>
      </header>

      <main className="flex-1">
        <section className="mx-auto max-w-3xl px-6 py-24 text-center">
          <p className="mb-4 text-sm font-medium uppercase tracking-widest text-neutral-400">
            Telegram-first commerce
          </p>
          <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">
            Sell on Telegram.
            <br />
            Your website updates itself.
          </h1>
          <p className="mx-auto mt-6 max-w-xl text-neutral-500">
            Post2Shop lives inside Telegram. Message the bot, connect your channel, and keep posting products like
            you always do — your online store builds and updates itself automatically. No dashboard required.
          </p>
          <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Link href={telegramUrl} target="_blank">
              <Button size="lg" className="w-full sm:w-auto">
                💬 Start with Telegram
              </Button>
            </Link>
            <a href="#how-it-works">
              <Button size="lg" variant="outline" className="w-full sm:w-auto">
                See demo
              </Button>
            </a>
          </div>
          <p className="mt-3 text-xs text-neutral-400">
            Prefer a web-based setup? You can also{" "}
            <Link href="/login" className="underline">
              create your shop from the browser
            </Link>
            .
          </p>
        </section>

        <section id="how-it-works" className="border-t border-neutral-200 bg-neutral-50 py-20">
          <div className="mx-auto grid max-w-5xl gap-8 px-6 sm:grid-cols-3">
            <Step n={1} title="Message the bot" desc="Open the Telegram bot, tap 'Connect my Telegram channel', and follow the prompts — entirely inside Telegram." />
            <Step n={2} title="Post like always" desc="Publish a product photo + caption in your channel, the way you already do." />
            <Step n={3} title="Shop updates itself" desc="The bot parses price, sizes, colors, and delivery info, and your public storefront updates automatically." />
          </div>
        </section>
      </main>

      <footer className="border-t border-neutral-200 py-8 text-center text-xs text-neutral-400">
        Post2Shop — an MVP. Built with Next.js, Supabase, and the Telegram Bot API.
      </footer>
    </div>
  );
}

function Step({ n, title, desc }: { n: number; title: string; desc: string }) {
  return (
    <div>
      <div className="mb-3 flex h-8 w-8 items-center justify-center rounded-full bg-neutral-900 text-sm font-semibold text-white">
        {n}
      </div>
      <h3 className="font-semibold">{title}</h3>
      <p className="mt-1 text-sm text-neutral-500">{desc}</p>
    </div>
  );
}
