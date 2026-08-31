// Core domain types shared across the app.
// These mirror the Postgres schema in supabase/migrations/0001_init.sql

export type Plan = "free" | "pro" | "business";

export type ShopTheme = "minimal" | "fashion" | "premium" | "electronics" | "universal";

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
  status: ProductStatus;
  stock_status: StockStatus;
  source: ProductSource;
  raw_caption: string | null;
  created_at: string;
  updated_at: string;
  product_images?: ProductImage[];
  product_variants?: ProductVariant[];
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
