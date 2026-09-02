import { ImageResponse } from "next/og";
import { getCardStyle } from "./card-styles";
import type { TelegramPostStyle } from "@/types";

export interface CardInput {
  productName: string;
  brandName: string | null;
  price: number | null;
  oldPrice: number | null;
  currency: string;
  imageUrl: string | null;
  style: TelegramPostStyle;
}

const WIDTH = 1080;
const HEIGHT = 1350;

function formatPrice(price: number, currency: string): string {
  return `${price.toLocaleString("en-US")} ${currency}`;
}

/**
 * System A: fast, no-AI-required marketing card renderer. Pure
 * server-side composition (satori/resvg via next/og — already bundled with
 * Next.js, no extra native dependencies) — works instantly and for free,
 * every time. See app/api/preview-card/route.ts for the Route Handler that
 * serves this.
 */
export function renderProductCard(input: CardInput): ImageResponse {
  const s = getCardStyle(input.style);
  const hasDiscount = Boolean(input.oldPrice && input.price && input.oldPrice > input.price);
  const discountPct = hasDiscount ? Math.round(((input.oldPrice! - input.price!) / input.oldPrice!) * 100) : 0;

  // No product photo: don't pretend there's an image slot (a placeholder
  // icon floating in a mostly-empty 65%-height panel looked broken,
  // especially on "minimal"'s plain white background). Use a deliberate,
  // typography-led layout instead — the product name is the visual anchor,
  // filling the whole card properly.
  if (!input.imageUrl) {
    return new ImageResponse(
      (
        <div
          style={{
            width: "100%",
            height: "100%",
            display: "flex",
            flexDirection: "column",
            justifyContent: "center",
            gap: 56,
            background: s.background,
            fontFamily: "sans-serif",
            padding: "88px 72px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
            <span style={{ fontSize: 56 }}>🛍️</span>
            <span style={{ fontSize: 32, color: s.accent, fontWeight: 700, letterSpacing: 3, textTransform: "uppercase" }}>
              {input.brandName || "Post2Shop"}
            </span>
          </div>

          <span
            style={{
              display: "flex",
              fontSize: 92,
              color: s.textColor,
              fontWeight: s.fontWeight,
              lineHeight: 1.15,
              textTransform: s.uppercase ? "uppercase" : "none",
            }}
          >
            {input.productName}
          </span>

          <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
            {hasDiscount && (
              <div
                style={{
                  display: "flex",
                  alignSelf: "flex-start",
                  background: s.badgeBg,
                  color: s.badgeText,
                  borderRadius: 999,
                  padding: "12px 28px",
                  fontSize: 30,
                  fontWeight: 800,
                }}
              >
                -{discountPct}%
              </div>
            )}
            <div style={{ display: "flex", alignItems: "baseline", gap: 24 }}>
              {input.price !== null && (
                <span style={{ fontSize: 72, color: s.accent, fontWeight: 800 }}>{formatPrice(input.price, input.currency)}</span>
              )}
              {hasDiscount && (
                <span style={{ fontSize: 36, color: s.mutedColor, textDecoration: "line-through" }}>
                  {formatPrice(input.oldPrice!, input.currency)}
                </span>
              )}
            </div>
          </div>
        </div>
      ),
      { width: WIDTH, height: HEIGHT }
    );
  }

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          background: s.background,
          fontFamily: "sans-serif",
          position: "relative",
        }}
      >
        {/* Product image fills the top ~65% */}
        <div style={{ display: "flex", width: "100%", height: "65%", position: "relative" }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={input.imageUrl}
            alt=""
            width={WIDTH}
            height={Math.round(HEIGHT * 0.65)}
            style={{ objectFit: "cover", width: "100%", height: "100%" }}
          />

          {hasDiscount && (
            <div
              style={{
                position: "absolute",
                top: 40,
                right: 40,
                display: "flex",
                background: s.badgeBg,
                color: s.badgeText,
                borderRadius: 999,
                padding: "14px 28px",
                fontSize: 34,
                fontWeight: 800,
              }}
            >
              -{discountPct}%
            </div>
          )}
        </div>

        {/* Info panel fills the bottom ~35% */}
        <div style={{ display: "flex", flexDirection: "column", flex: 1, padding: "56px 64px", justifyContent: "center", gap: 18 }}>
          {input.brandName && (
            <span style={{ fontSize: 30, color: s.accent, fontWeight: 700, letterSpacing: 2, textTransform: "uppercase" }}>
              {input.brandName}
            </span>
          )}
          <span
            style={{
              fontSize: 62,
              color: s.textColor,
              fontWeight: s.fontWeight,
              lineHeight: 1.1,
              textTransform: s.uppercase ? "uppercase" : "none",
            }}
          >
            {input.productName}
          </span>

          <div style={{ display: "flex", alignItems: "baseline", gap: 20, marginTop: 8 }}>
            {input.price !== null && (
              <span style={{ fontSize: 54, color: s.accent, fontWeight: 800 }}>{formatPrice(input.price, input.currency)}</span>
            )}
            {hasDiscount && (
              <span style={{ fontSize: 32, color: s.mutedColor, textDecoration: "line-through" }}>
                {formatPrice(input.oldPrice!, input.currency)}
              </span>
            )}
          </div>
        </div>

        {/* Watermark */}
        <div style={{ position: "absolute", bottom: 24, right: 32, display: "flex" }}>
          <span style={{ fontSize: 22, color: s.mutedColor, opacity: 0.7 }}>Post2Shop</span>
        </div>
      </div>
    ),
    { width: WIDTH, height: HEIGHT }
  );
}
