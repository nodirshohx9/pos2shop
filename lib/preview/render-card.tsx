import { ImageResponse } from "next/og";
import { getCardStyle } from "./card-styles";
import { categoryIcon, categoryLabel } from "./category-visuals";
import type { ReactNode } from "react";
import type { TelegramPostStyle } from "@/types";

export interface CardInput {
  productName: string;
  brandName: string | null;
  price: number | null;
  oldPrice: number | null;
  currency: string;
  imageUrl: string | null;
  /** Internet photo: shown whole (never cropped) on a light background. */
  imageIsSample?: boolean;
  style: TelegramPostStyle;
  /** Drives the eyebrow icon/label and no-image glyph — see lib/preview/category-visuals.ts. */
  category?: string | null;
  /** Shown as a small chip near the title, e.g. "Orange". Never invented — only passed when the seller/normalizer actually knows it. */
  colorLabel?: string | null;
}

const WIDTH = 1080;
const HEIGHT = 1350;
const PAD = 56;

function formatPrice(price: number, currency: string): string {
  return `${price.toLocaleString("en-US")} ${currency}`;
}

/** Small rounded chip — used for the category/brand eyebrow, the color badge, and the discount badge. Kept as one helper so every chip in the card shares the same shape language. */
function Chip({
  children,
  bg,
  color,
  size = 26,
}: {
  children: ReactNode;
  bg: string;
  color: string;
  size?: number;
}) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 10,
        background: bg,
        color,
        borderRadius: 999,
        padding: "10px 22px",
        fontSize: size,
        fontWeight: 700,
      }}
    >
      {children}
    </div>
  );
}

/**
 * System A: fast, no-AI-required marketing card renderer. Pure
 * server-side composition (satori/resvg via next/og — already bundled with
 * Next.js, no extra native dependencies) — works instantly and for free,
 * every time. See app/api/preview-card/route.ts for the Route Handler that
 * serves this.
 *
 * Designed as a "poster", not a data sheet: one hero focal point (the photo,
 * or — when there isn't one — a large soft category glyph so the card never
 * looks like an empty template), a short eyebrow (category + brand), a clean
 * title, an optional color chip, and a single strong price line. Everything
 * else (delivery/contact/features) belongs in the caption text, not here.
 */
export function renderProductCard(input: CardInput): ImageResponse {
  const s = getCardStyle(input.style);
  const hasDiscount = Boolean(input.oldPrice && input.price && input.oldPrice > input.price);
  const discountPct = hasDiscount ? Math.round(((input.oldPrice! - input.price!) / input.oldPrice!) * 100) : 0;
  const icon = categoryIcon(input.category);
  const catLabel = categoryLabel(input.category);
  const eyebrow = [input.brandName?.toUpperCase(), catLabel].filter(Boolean).join(" · ");

  // No product photo: a deliberate, typography-led "poster" layout — a
  // large, softly-faded category glyph anchors the composition instead of
  // an empty image slot, so the card never reads as a broken/half-filled
  // template. The product name stays the star; the glyph is texture, not
  // content.
  if (!input.imageUrl) {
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
            padding: PAD,
            position: "relative",
          }}
        >
          {/* Oversized faded glyph — pure texture, sits behind everything. */}
          <div
            style={{
              display: "flex",
              position: "absolute",
              top: -60,
              right: -40,
              fontSize: 520,
              opacity: 0.07,
              lineHeight: 1,
            }}
          >
            {icon}
          </div>

          <div style={{ display: "flex", flexDirection: "column", flex: 1, justifyContent: "center", gap: 40, position: "relative" }}>
            {eyebrow && (
              <div style={{ display: "flex" }}>
                <Chip bg={s.badgeBg} color={s.badgeText} size={26}>
                  <span>{icon}</span>
                  <span style={{ letterSpacing: 2 }}>{eyebrow}</span>
                </Chip>
              </div>
            )}

            <span
              style={{
                display: "flex",
                fontSize: input.productName.length > 24 ? 76 : 96,
                color: s.textColor,
                fontWeight: s.fontWeight,
                lineHeight: 1.12,
                textTransform: s.uppercase ? "uppercase" : "none",
              }}
            >
              {input.productName}
            </span>

            {input.colorLabel && (
              <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                <div style={{ display: "flex", width: 22, height: 22, borderRadius: 999, background: s.accent }} />
                <span style={{ fontSize: 32, color: s.mutedColor, fontWeight: 500 }}>{input.colorLabel}</span>
              </div>
            )}

            <div style={{ display: "flex", width: 96, height: 6, borderRadius: 999, background: s.accent, opacity: 0.9 }} />

            <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
              {hasDiscount && (
                <div style={{ display: "flex", alignSelf: "flex-start" }}>
                  <Chip bg={s.badgeBg} color={s.badgeText} size={30}>
                    -{discountPct}%
                  </Chip>
                </div>
              )}
              <div style={{ display: "flex", alignItems: "baseline", gap: 24 }}>
                {input.price !== null && (
                  <span style={{ fontSize: 72, color: s.accent, fontWeight: 800 }}>{formatPrice(input.price, input.currency)}</span>
                )}
                {hasDiscount && (
                  <span style={{ fontSize: 34, color: s.mutedColor, textDecoration: "line-through" }}>
                    {formatPrice(input.oldPrice!, input.currency)}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div style={{ display: "flex", justifyContent: "flex-end" }}>
            <Chip bg="rgba(255,255,255,0.08)" color={s.mutedColor} size={20}>
              Post2Shop
            </Chip>
          </div>
        </div>
      ),
      { width: WIDTH, height: HEIGHT }
    );
  }

  const imageHeight = Math.round((HEIGHT - PAD * 2) * 0.6);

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
          padding: PAD,
        }}
      >
        {/* Framed hero photo — rounded, with a floating eyebrow chip and a
            soft bottom scrim that blends the photo into the text panel
            below, instead of a hard full-bleed edge that read as a rough
            template cutoff. */}
        <div style={{ display: "flex", width: "100%", height: imageHeight, position: "relative", borderRadius: 32, overflow: "hidden", background: input.imageIsSample ? "#ffffff" : "transparent" }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={input.imageUrl}
            alt=""
            width={WIDTH - PAD * 2}
            height={imageHeight}
            style={{ objectFit: input.imageIsSample ? "contain" : "cover", width: "100%", height: "100%" }}
          />

          {!input.imageIsSample && (
            <div
              style={{
                display: "flex",
                position: "absolute",
                left: 0,
                right: 0,
                bottom: 0,
                height: "40%",
                background: `linear-gradient(to bottom, rgba(0,0,0,0), ${s.scrimColor})`,
              }}
            />
          )}

          {eyebrow && (
            <div style={{ display: "flex", position: "absolute", top: 28, left: 28 }}>
              <Chip bg="rgba(0,0,0,0.55)" color="#ffffff" size={22}>
                <span>{icon}</span>
                <span style={{ letterSpacing: 2 }}>{eyebrow}</span>
              </Chip>
            </div>
          )}

          {hasDiscount && (
            <div style={{ display: "flex", position: "absolute", top: 28, right: 28 }}>
              <Chip bg={s.badgeBg} color={s.badgeText} size={30}>
                -{discountPct}%
              </Chip>
            </div>
          )}
        </div>

        {/* Info panel */}
        <div style={{ display: "flex", flexDirection: "column", flex: 1, paddingTop: 44, gap: 16 }}>
          <span
            style={{
              display: "flex",
              fontSize: input.productName.length > 24 ? 50 : 60,
              color: s.textColor,
              fontWeight: s.fontWeight,
              lineHeight: 1.12,
              textTransform: s.uppercase ? "uppercase" : "none",
            }}
          >
            {input.productName}
          </span>

          {input.colorLabel && (
            <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
              <div style={{ display: "flex", width: 20, height: 20, borderRadius: 999, background: s.accent }} />
              <span style={{ fontSize: 30, color: s.mutedColor, fontWeight: 500 }}>{input.colorLabel}</span>
            </div>
          )}

          <div style={{ display: "flex", width: 80, height: 6, borderRadius: 999, background: s.accent, opacity: 0.9, marginTop: 4 }} />

          <div style={{ display: "flex", alignItems: "baseline", gap: 20, marginTop: 8 }}>
            {input.price !== null && (
              <span style={{ fontSize: 56, color: s.accent, fontWeight: 800 }}>{formatPrice(input.price, input.currency)}</span>
            )}
            {hasDiscount && (
              <span style={{ fontSize: 32, color: s.mutedColor, textDecoration: "line-through" }}>
                {formatPrice(input.oldPrice!, input.currency)}
              </span>
            )}
          </div>
        </div>

        <div style={{ display: "flex", justifyContent: "flex-end" }}>
          <Chip bg="rgba(255,255,255,0.08)" color={s.mutedColor} size={20}>
            Post2Shop
          </Chip>
        </div>
      </div>
    ),
    { width: WIDTH, height: HEIGHT }
  );
}
