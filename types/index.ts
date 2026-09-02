// Core domain types shared across the app.
// These mirror the Postgres schema in supabase/migrations/0001_init.sql

export type Plan = "free" | "pro" | "business";

export type ShopTheme = "minimal" | "fashion" | "premium" | "electronics" | "beauty" | "universal";

/** Shared across the Telegram post caption AND its preview image — one style drives both. */
export type TelegramPostStyle = "premium" | "minimal" | "fashion" | "electronics" | "urgent_sale" | "luxury";

export type TelegramPostStatus = "draft" | "generating" | "ready" | "published" | "failed";

export type ProductStatus = "published" | "hidden" | "draft";
export type StockStatus = "in_stock" | "out_of_stock";
export type ProductSource = "telegram" | "forwarded" | "manual";

export interface Profile {
  id: string;
  email: string | null;
  is_admin: boolean;
  plan: Plan;
  created_at: string;
}

export interface Shop {
  id: string;
  user_id: string | null;
  name: string;
  slug: string;
  description: string | null;
  logo_url: string | null;
  theme: ShopTheme;
  category: string | null;
  telegram_username: string | null;
  telegram_owner_id: number | null;
  order_url: string | null;
  plan: Plan;
  product_limit: number;
  default_delivery: string | null;
  preferred_style: TelegramPostStyle | null;
  last_channel_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface TelegramChannel {
  id: string;
  shop_id: string;
  telegram_channel_id: number;
  channel_username: string | null;
  channel_title: string | null;
  status: "active" | "disconnected";
  bot_can_post: boolean;
  connected_by_telegram_user_id: number | null;
  connected_at: string;
}

export interface ProductVariant {
  id: string;
  product_id: string;
  type: "size" | "color";
  value: string;
  sort_order: number;
}

export interface ProductImage {
  id: string;
  product_id: string;
  image_url: string;
  sort_order: number;
  telegram_file_id: string | null;
}

export interface Product {
  id: string;
  shop_id: string;
  telegram_message_id: number | null;
  telegram_channel_id: number | null;
  name: string;
  slug: string;
  description: string | null;
  price: number | null;
  old_price: number | null;
  currency: string;
  category: string | null;
  sizes: string[];
  colors: string[];
  delivery_info: string | null;
  seller_contact: string | null;
  brand_name: string | null;
  payment_info: string | null;
  cta_text: string | null;
  researched_facts: string[];
  status: ProductStatus;
  stock_status: StockStatus;
  source: ProductSource;
  raw_caption: string | null;
  created_at: string;
  updated_at: string;
  product_images?: ProductImage[];
  product_variants?: ProductVariant[];
}

export interface GeneratedWebsite {
  id: string;
  product_id: string;
  template: ShopTheme;
  headline: string | null;
  tagline: string | null;
  description: string | null;
  features: string[];
  faq: { question: string; answer: string }[];
  delivery_section: string | null;
  cta_text: string | null;
  status: "draft" | "ready";
  created_at: string;
  updated_at: string;
}

export interface TelegramPost {
  id: string;
  product_id: string;
  shop_id: string;
  channel_id: string | null;
  style: TelegramPostStyle;
  language: "uz" | "ru" | "en";
  headline: string | null;
  caption: string | null;
  hashtags: string[];
  preview_image_url: string | null;
  telegram_message_id: number | null;
  status: TelegramPostStatus;
  error: string | null;
  created_at: string;
  /** Set when status transitions to "generating" — used to detect a stale/stuck generation (see lib/telegram/post-generation.ts). */
  generation_started_at: string | null;
  published_at: string | null;
}

export type TextAiProvider = "mock" | "openai" | "anthropic" | "gemini";
export type ImageAiProvider = "mock" | "template" | "openai" | "gemini";

export interface AiProviderSettings {
  text_provider: TextAiProvider;
  text_api_key_encrypted: string | null;
  image_provider: ImageAiProvider;
  image_api_key_encrypted: string | null;
  updated_at: string;
}

export type GenerationJobType = "website" | "telegram_caption" | "telegram_image";
export type GenerationJobStatus = "pending" | "running" | "ready" | "failed";

export interface GenerationJob {
  id: string;
  product_id: string | null;
  job_type: GenerationJobType;
  status: GenerationJobStatus;
  provider: string | null;
  input: unknown;
  output: unknown;
  error: string | null;
  created_at: string;
  completed_at: string | null;
}

export interface TelegramMessageRow {
  id: string;
  shop_id: string | null;
  telegram_channel_id: number;
  telegram_message_id: number;
  message_type: "new" | "edited" | "forwarded";
  raw_payload: unknown;
  processed: boolean;
  product_id: string | null;
  created_at: string;
}

export interface AiParsingLog {
  id: string;
  telegram_message_id: string | null;
  shop_id: string | null;
  provider: string;
  input_text: string;
  output_json: unknown;
  success: boolean;
  error: string | null;
  created_at: string;
}

export type AnalyticsEventType = "shop_view" | "product_view" | "cta_click";

export interface AnalyticsEvent {
  id: string;
  shop_id: string;
  product_id: string | null;
  event_type: AnalyticsEventType;
  meta: Record<string, unknown> | null;
  created_at: string;
}

export interface Subscription {
  id: string;
  shop_id: string;
  plan: Plan;
  status: "active" | "canceled";
  current_period_end: string | null;
  created_at: string;
}

export interface TelegramBotSession {
  id: string;
  telegram_user_id: number;
  state: string;
  data: Record<string, unknown>;
  updated_at: string;
}
