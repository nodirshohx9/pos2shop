import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function Home() {
  return (
    <div className="flex min-h-screen flex-col bg-white text-neutral-900">
      <header className="border-b border-neutral-200">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4">
          <span className="text-lg font-bold tracking-tight">Post2Shop</span>
          <nav className="flex items-center gap-4 text-sm">
            <Link href="/dev/mock-telegram" className="text-neutral-500 hover:text-neutral-900">
              Try the demo
            </Link>
            <Link href="/login">
              <Button size="sm">Dashboard</Button>
            </Link>
          </nav>
        </div>
      </header>

      <main className="flex-1">
        <section className="mx-auto max-w-3xl px-6 py-24 text-center">
          <p className="mb-4 text-sm font-medium uppercase tracking-widest text-neutral-400">
            Telegram → Online Shop
          </p>
          <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">
            Sell on Telegram.
            <br />
            Your website updates itself.
          </h1>
          <p className="mx-auto mt-6 max-w-xl text-neutral-500">
            Keep posting products in your Telegram channel like you always do. Post2Shop reads every post and
            automatically builds and updates a real online store — no double data entry.
          </p>
          <div className="mt-8 flex justify-center gap-3">
            <Link href="/login">
              <Button size="lg">Create your shop</Button>
            </Link>
            <Link href="/dev/mock-telegram">
              <Button size="lg" variant="outline">
                See it work (no bot needed)
              </Button>
            </Link>
          </div>
        </section>

        <section className="border-t border-neutral-200 bg-neutral-50 py-20">
          <div className="mx-auto grid max-w-5xl gap-8 px-6 sm:grid-cols-3">
            <Step n={1} title="Post in Telegram" desc="Publish a product photo + caption in your channel, like always." />
            <Step n={2} title="We read it" desc="Post2Shop's bot parses the caption for price, sizes, colors, and delivery info." />
            <Step n={3} title="Shop updates itself" desc="Your public storefront and product page appear automatically." />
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
