/**
 * `npm run ai:check` — a safe, cheap diagnostic for the Gemini text
 * pipeline used by product research + Telegram caption generation. Never
 * prints the API key. Makes at most ONE tiny Gemini call (a 5-token cap)
 * so it doesn't meaningfully consume quota/tokens.
 *
 * Reports:
 *   AI provider: gemini | openai | anthropic | mock
 *   API key configured: yes/no
 *   Model used
 *   Gemini reachable: yes/no
 *   Test latency
 *   Error (if any) — never the key itself
 */
import fs from "fs";
import path from "path";

const envPath = path.join(__dirname, "..", ".env.local");
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, "utf8").split("\n")) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2];
  }
}

async function main() {
  const provider = process.env.AI_PROVIDER || "mock";
  console.log(`AI provider: ${provider}`);

  if (provider !== "gemini") {
    console.log("Gemini is not the active AI_PROVIDER — nothing further to check.");
    console.log(provider === "mock" ? "(Running in mock mode — captions use the deterministic local template.)" : "");
    return;
  }

  const apiKey = process.env.GEMINI_API_KEY;
  console.log(`API key configured: ${apiKey ? "yes" : "no"}`);
  if (!apiKey) {
    console.log("Set GEMINI_API_KEY in .env.local to enable Gemini. The bot will keep working via the local caption fallback either way.");
    return;
  }

  const { geminiModel, pingGemini } = await import("../lib/ai/text-client");
  console.log(`Model: ${geminiModel()}`);

  const result = await pingGemini(apiKey);
  console.log(`Gemini reachable: ${result.ok ? "yes" : "no"}`);
  console.log(`Test latency: ${result.latencyMs}ms`);
  if (!result.ok) {
    console.log(`Error: ${result.error}`);
    console.log("The bot will still work — every Gemini call falls back to the local deterministic caption/template on failure.");
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error("ai:check failed:", (err as Error).message);
  process.exit(1);
});
