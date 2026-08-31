import { MockBotChat } from "@/components/dev/mock-bot-chat";

export const dynamic = "force-dynamic";

export default function MockBotPage() {
  if (process.env.NODE_ENV === "production") {
    return (
      <div className="mx-auto max-w-lg px-4 py-20 text-center text-neutral-500">
        The mock Telegram bot tester is only available in development.
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl px-4 py-10">
      <h1 className="text-2xl font-semibold">Mock Telegram bot</h1>
      <p className="mt-1 text-sm text-neutral-500">
        Test the full bot conversation — main menu, channel connect, product editing — without a real
        <code> TELEGRAM_BOT_TOKEN</code>. This drives the exact same handlers the production webhook uses; only the
        outgoing Telegram API calls are mocked.
      </p>
      <p className="mt-1 text-xs text-neutral-400">
        Available only while <code>TELEGRAM_BOT_TOKEN</code> is unset. To test channel product parsing directly
        (without the conversation), use{" "}
        <a href="/dev/mock-telegram" className="underline">
          /dev/mock-telegram
        </a>{" "}
        instead.
      </p>

      <div className="mt-6">
        <MockBotChat />
      </div>
    </div>
  );
}
