const TELEGRAM_API = "https://api.telegram.org";

function botToken(): string {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) throw new Error("TELEGRAM_BOT_TOKEN is not configured.");
  return token;
}

export function isTelegramConfigured(): boolean {
  return Boolean(process.env.TELEGRAM_BOT_TOKEN);
}

/** Telegram bot tokens are formatted "<bot_id>:<hash>" — no extra API call needed. */
export function getBotId(): number {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) return 0;
  return Number(token.split(":")[0]) || 0;
}

// ---------------------------------------------------------------------------
// Mock mode: when no TELEGRAM_BOT_TOKEN is configured, every outgoing call
// below is recorded here instead of hitting the real Telegram API. This lets
// the full bot conversation (menus, channel connect, product editing) be
// exercised from /dev/mock-bot with zero credentials — see
// app/api/dev/mock-bot-update/route.ts.
// ---------------------------------------------------------------------------
export interface MockOutboxEntry {
  method: string;
  chatId?: number | string;
  text?: string;
  replyMarkup?: unknown;
}

let mockOutbox: MockOutboxEntry[] = [];
let mockMessageIdCounter = 1;

export function resetMockOutbox() {
  mockOutbox = [];
}

export function getMockOutbox(): MockOutboxEntry[] {
  return mockOutbox;
}

async function callTelegram<T = unknown>(method: string, payload: Record<string, unknown>): Promise<T> {
  const res = await fetch(`${TELEGRAM_API}/bot${botToken()}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
  const json = await res.json();
  if (!json.ok) {
    throw new Error(`Telegram API ${method} failed: ${json.description ?? res.statusText}`);
  }
  return json.result as T;
}

export interface InlineButton {
  text: string;
  callback_data?: string;
  url?: string;
}

export function inlineKeyboard(rows: InlineButton[][]) {
  return { inline_keyboard: rows };
}

export async function sendMessage(
  chatId: number | string,
  text: string,
  options?: { replyMarkup?: ReturnType<typeof inlineKeyboard>; parseMode?: "Markdown" | "HTML" }
) {
  if (!isTelegramConfigured()) {
    mockOutbox.push({ method: "sendMessage", chatId, text, replyMarkup: options?.replyMarkup });
    return { message_id: mockMessageIdCounter++, chat: { id: chatId }, text, date: Date.now() / 1000 };
  }
  return callTelegram("sendMessage", {
    chat_id: chatId,
    text,
    parse_mode: options?.parseMode ?? "Markdown",
    reply_markup: options?.replyMarkup,
    disable_web_page_preview: true,
  });
}

export async function answerCallbackQuery(callbackQueryId: string, text?: string) {
  if (!isTelegramConfigured()) {
    mockOutbox.push({ method: "answerCallbackQuery", text });
    return true;
  }
  return callTelegram("answerCallbackQuery", { callback_query_id: callbackQueryId, text });
}

export async function editMessageReplyMarkup(
  chatId: number | string,
  messageId: number,
  replyMarkup?: ReturnType<typeof inlineKeyboard>
) {
  if (!isTelegramConfigured()) {
    mockOutbox.push({ method: "editMessageReplyMarkup", chatId, replyMarkup });
    return true;
  }
  return callTelegram("editMessageReplyMarkup", {
    chat_id: chatId,
    message_id: messageId,
    reply_markup: replyMarkup,
  });
}

/** Resolves a Telegram file_id to a downloadable https URL. */
export async function getFileUrl(fileId: string): Promise<string> {
  if (!isTelegramConfigured()) {
    // In mock mode, dev tooling passes real https image URLs as the "file id"
    // directly (see /dev/mock-bot), so just echo it back.
    return fileId;
  }
  const result = await callTelegram<{ file_path: string }>("getFile", { file_id: fileId });
  return `${TELEGRAM_API}/file/bot${botToken()}/${result.file_path}`;
}

/**
 * Confirms the bot is an administrator of `chatId`. Used to verify channel
 * ownership during the channel-connect flow. In mock mode this always
 * succeeds so the flow can be tested end-to-end without a real channel.
 */
export async function isBotAdminOfChat(chatId: number): Promise<boolean> {
  if (!isTelegramConfigured()) return true;
  try {
    const member = await callTelegram<{ status: string }>("getChatMember", {
      chat_id: chatId,
      user_id: getBotId(),
    });
    return member.status === "administrator" || member.status === "creator";
  } catch {
    return false;
  }
}

export async function setWebhook(url: string, secretToken: string) {
  return callTelegram("setWebhook", {
    url,
    secret_token: secretToken,
    allowed_updates: ["message", "channel_post", "edited_channel_post", "callback_query"],
  });
}

export async function deleteWebhook() {
  return callTelegram("deleteWebhook", {});
}

export async function getWebhookInfo() {
  return callTelegram("getWebhookInfo", {});
}
