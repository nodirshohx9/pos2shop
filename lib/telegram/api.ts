import { timed } from "./perf";
import { fetchWithTimeout } from "@/lib/fetch-with-timeout";

const TELEGRAM_API = "https://api.telegram.org";

// No Telegram API call may hang forever — bounded so a network stall never
// leaves the bot (or a caller awaiting it) stuck indefinitely.
const TELEGRAM_TIMEOUT_MS = 10_000;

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
  photoUrl?: string;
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

async function rawCall<T>(method: string, payload: Record<string, unknown>, timeoutMs = TELEGRAM_TIMEOUT_MS): Promise<T> {
  const res = await fetchWithTimeout(
    `${TELEGRAM_API}/bot${botToken()}/${method}`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    },
    timeoutMs
  );
  const json = await res.json();
  if (!json.ok) {
    const err = new Error(`Telegram API ${method} failed: ${json.description ?? res.statusText}`) as Error & {
      errorCode?: number;
      retryAfter?: number;
    };
    err.errorCode = json.error_code;
    err.retryAfter = json.parameters?.retry_after;
    throw err;
  }
  return json.result as T;
}

async function callWithRetry<T>(method: string, payload: Record<string, unknown>): Promise<T> {
  try {
    return await rawCall<T>(method, payload);
  } catch (err) {
    const retryAfter =
      (err as { errorCode?: number; retryAfter?: number }).errorCode === 429
        ? (err as { retryAfter?: number }).retryAfter
        : undefined;
    if (retryAfter && retryAfter > 0) {
      const waitMs = Math.min(retryAfter, 5) * 1000;
      console.warn(`[telegram] rate limited on ${method}, retrying in ${waitMs}ms`);
      await new Promise((r) => setTimeout(r, waitMs));
      return rawCall<T>(method, payload);
    }
    throw err;
  }
}

/**
 * Every real Telegram API call goes through here — one choke point for
 * timing (see lib/telegram/perf.ts) and 429 handling. On a rate limit,
 * waits exactly the `retry_after` Telegram reports (capped at 5s) and
 * retries ONCE — no blind retry storms.
 */
async function callTelegram<T = unknown>(method: string, payload: Record<string, unknown>): Promise<T> {
  return timed(`telegram:${method}`, callWithRetry<T>(method, payload));
}

export interface InlineButton {
  text: string;
  callback_data?: string;
  url?: string;
}

export function inlineKeyboard(rows: InlineButton[][]) {
  return { inline_keyboard: rows };
}

/**
 * `parseMode: null` (as opposed to simply omitting it) means "no entity
 * parsing at all" — for text that contains arbitrary/unescaped
 * user-supplied content (a product name, an @username, free-typed delivery
 * text...) where a lone `_`/`*`/`` ` ``/`[` would otherwise make Telegram's
 * legacy Markdown parser reject the ENTIRE message with "can't find end of
 * the entity". Every hand-written prompt/menu string in this file's
 * callers is a string WE control and stays safe with the default Markdown.
 */
type ParseModeOption = "Markdown" | "HTML" | null;
function resolveParseMode(parseMode: ParseModeOption | undefined): "Markdown" | "HTML" | undefined {
  if (parseMode === null) return undefined;
  return parseMode ?? "Markdown";
}

export async function sendMessage(
  chatId: number | string,
  text: string,
  options?: { replyMarkup?: ReturnType<typeof inlineKeyboard>; parseMode?: ParseModeOption }
) {
  if (!isTelegramConfigured()) {
    mockOutbox.push({ method: "sendMessage", chatId, text, replyMarkup: options?.replyMarkup });
    return { message_id: mockMessageIdCounter++, chat: { id: chatId }, text, date: Date.now() / 1000 };
  }
  return callTelegram("sendMessage", {
    chat_id: chatId,
    text,
    parse_mode: resolveParseMode(options?.parseMode),
    reply_markup: options?.replyMarkup,
    disable_web_page_preview: true,
  });
}

/**
 * Sends a photo (by URL) with an optional caption — used to publish a
 * generated Telegram post (preview image + caption) to a channel, and to
 * preview it privately to the seller first.
 */
/**
 * Telegram's servers fetch a sendPhoto URL themselves — a URL that only
 * resolves on this machine (localhost/private LAN, e.g. the template
 * renderer's NEXT_PUBLIC_APP_URL during local dev with no public tunnel)
 * is meaningless to them and fails with "wrong HTTP URL specified".
 */
function isUnreachableFromTelegram(url: string): boolean {
  try {
    const { hostname } = new URL(url);
    return (
      hostname === "localhost" ||
      hostname === "127.0.0.1" ||
      hostname === "0.0.0.0" ||
      /^192\.168\.\d{1,3}\.\d{1,3}$/.test(hostname) ||
      /^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(hostname) ||
      /^172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}$/.test(hostname)
    );
  } catch {
    return false;
  }
}

/**
 * sendPhoto with a URL Telegram can't reach itself: fetch the bytes
 * ourselves (a normal same-machine request, unlike Telegram's) and upload
 * them directly instead of passing the URL through.
 */
async function sendPhotoAsFile(
  chatId: number | string,
  photoUrl: string,
  options?: { caption?: string; replyMarkup?: ReturnType<typeof inlineKeyboard>; parseMode?: ParseModeOption }
) {
  const imageRes = await fetchWithTimeout(photoUrl, {}, TELEGRAM_TIMEOUT_MS);
  if (!imageRes.ok) throw new Error(`Could not fetch the local preview image (${imageRes.status}) at ${photoUrl}`);
  const blob = await imageRes.blob();

  const form = new FormData();
  form.append("chat_id", String(chatId));
  form.append("photo", blob, "preview.png");
  if (options?.caption) form.append("caption", options.caption);
  const resolvedParseMode = resolveParseMode(options?.parseMode);
  if (resolvedParseMode) form.append("parse_mode", resolvedParseMode);
  if (options?.replyMarkup) form.append("reply_markup", JSON.stringify(options.replyMarkup));

  return timed(
    "telegram:sendPhoto(file)",
    (async () => {
      const res = await fetchWithTimeout(`${TELEGRAM_API}/bot${botToken()}/sendPhoto`, { method: "POST", body: form }, TELEGRAM_TIMEOUT_MS);
      const json = await res.json();
      if (!json.ok) throw new Error(`Telegram API sendPhoto failed: ${json.description ?? res.statusText}`);
      return json.result;
    })()
  );
}

export async function sendPhoto(
  chatId: number | string,
  photoUrl: string,
  options?: { caption?: string; replyMarkup?: ReturnType<typeof inlineKeyboard>; parseMode?: ParseModeOption }
) {
  if (!isTelegramConfigured()) {
    mockOutbox.push({ method: "sendPhoto", chatId, photoUrl, text: options?.caption, replyMarkup: options?.replyMarkup });
    return { message_id: mockMessageIdCounter++, chat: { id: chatId }, date: Date.now() / 1000 };
  }
  if (isUnreachableFromTelegram(photoUrl)) {
    return sendPhotoAsFile(chatId, photoUrl, options);
  }
  return callTelegram("sendPhoto", {
    chat_id: chatId,
    photo: photoUrl,
    caption: options?.caption,
    parse_mode: resolveParseMode(options?.parseMode),
    reply_markup: options?.replyMarkup,
  });
}

/**
 * Edits the text of a message the bot already sent — used to turn the
 * "✨ Post tayyorlanmoqda..." loading message into a live progress
 * percentage instead of a static line the seller stares at.
 */
export async function editMessageText(
  chatId: number | string,
  messageId: number,
  text: string,
  options?: { replyMarkup?: ReturnType<typeof inlineKeyboard>; parseMode?: ParseModeOption }
) {
  if (!isTelegramConfigured()) {
    mockOutbox.push({ method: "editMessageText", chatId, text, replyMarkup: options?.replyMarkup });
    return true;
  }
  return callTelegram("editMessageText", {
    chat_id: chatId,
    message_id: messageId,
    text,
    parse_mode: resolveParseMode(options?.parseMode),
    reply_markup: options?.replyMarkup,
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

export interface ChatInfo {
  id: number;
  title?: string;
  username?: string;
  type: string;
}

/** Resolves a channel by numeric id or @username. Returns null if not found/inaccessible. */
export async function getChat(idOrUsername: number | string): Promise<ChatInfo | null> {
  if (!isTelegramConfigured()) {
    // Mock mode: treat any @username as a resolvable channel so the connect
    // flow can be tested end-to-end without a real one.
    if (typeof idOrUsername === "string") {
      const username = idOrUsername.replace(/^@/, "");
      return { id: -Math.abs(hashCode(username)), title: `${username} (mock channel)`, username, type: "channel" };
    }
    return { id: idOrUsername, title: "Mock Channel", type: "channel" };
  }
  try {
    const chat = await callTelegram<ChatInfo>("getChat", { chat_id: idOrUsername });
    return chat;
  } catch {
    return null;
  }
}

function hashCode(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
  return h;
}

export interface ChannelPermissionCheck {
  exists: boolean;
  isAdmin: boolean;
  canPost: boolean;
}

/**
 * Confirms the bot is an administrator of `chatId` AND can actually post
 * messages there (channel admins can have posting rights revoked
 * individually). Used to verify channel ownership during the
 * channel-connect flow, and for the "🔄 Check Again" recheck. In mock mode
 * this always succeeds so the flow can be tested end-to-end without a real
 * channel.
 */
export async function checkBotChannelPermissions(chatId: number): Promise<ChannelPermissionCheck> {
  if (!isTelegramConfigured()) return { exists: true, isAdmin: true, canPost: true };
  try {
    const member = await callTelegram<{ status: string; can_post_messages?: boolean }>("getChatMember", {
      chat_id: chatId,
      user_id: getBotId(),
    });
    if (member.status === "creator") return { exists: true, isAdmin: true, canPost: true };
    if (member.status === "administrator") {
      return { exists: true, isAdmin: true, canPost: member.can_post_messages !== false };
    }
    return { exists: true, isAdmin: false, canPost: false };
  } catch (err) {
    const message = (err as Error).message.toLowerCase();
    if (message.includes("chat not found")) return { exists: false, isAdmin: false, canPost: false };
    return { exists: true, isAdmin: false, canPost: false };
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

/**
 * Long-polling fetch, used only by scripts/telegram-poll.ts (the optional
 * `npm run telegram` worker — an alternative to webhooks for local dev with
 * no public URL/tunnel required). `timeoutSeconds` is Telegram's long-poll
 * hold time, not a client-side sleep: the HTTP request itself blocks on
 * Telegram's end until an update arrives or the timeout elapses, so there
 * is never an idle polling loop with artificial delays between calls.
 */
export async function getUpdates(offset: number, timeoutSeconds: number) {
  return rawCall<
    Array<{
      update_id: number;
      message?: unknown;
      channel_post?: unknown;
      edited_channel_post?: unknown;
      callback_query?: unknown;
    }>
  >(
    "getUpdates",
    {
      offset,
      timeout: timeoutSeconds,
      allowed_updates: ["message", "channel_post", "edited_channel_post", "callback_query"],
    },
    // This request deliberately blocks on Telegram's end for up to
    // timeoutSeconds — the default TELEGRAM_TIMEOUT_MS would abort it
    // mid-poll. Give it that long plus a buffer for the round trip itself.
    timeoutSeconds * 1000 + 10_000
  );
}

export async function getWebhookInfo() {
  return callTelegram("getWebhookInfo", {});
}

/** Only ever call this at startup/debug time (e.g. telegram:bench) — never per-request. */
export async function getMe() {
  return callTelegram<{ id: number; username: string }>("getMe", {});
}
