import type { TelegramPostStyle } from "@/types";

export interface CardStyle {
  background: string;
  accent: string;
  textColor: string;
  mutedColor: string;
  badgeBg: string;
  badgeText: string;
  fontWeight: number;
  uppercase: boolean;
  /** Solid color the photo's bottom scrim fades into — the base tone of `background`, so a gradient photo→panel transition reads as one continuous poster instead of a hard cut. */
  scrimColor: string;
}

/**
 * Visual variants for the System A (template renderer) preview card — see
 * lib/preview/render-card.tsx. Deliberately simple: solid backgrounds +
 * flexbox layout only, since ImageResponse (satori) supports a limited CSS
 * subset.
 */
export const CARD_STYLES: Record<TelegramPostStyle, CardStyle> = {
  premium: {
    background: "linear-gradient(135deg, #1a1a1a 0%, #2d2d2d 100%)",
    accent: "#f0b429",
    textColor: "#ffffff",
    mutedColor: "#c9c9c9",
    badgeBg: "#f0b429",
    badgeText: "#1a1a1a",
    fontWeight: 700,
    uppercase: false,
    scrimColor: "#232323",
  },
  minimal: {
    background: "#ffffff",
    accent: "#111111",
    textColor: "#111111",
    mutedColor: "#666666",
    badgeBg: "#111111",
    badgeText: "#ffffff",
    fontWeight: 600,
    uppercase: false,
    scrimColor: "#ffffff",
  },
  fashion: {
    background: "linear-gradient(160deg, #0d0d0d 0%, #262626 100%)",
    accent: "#ff3b7f",
    textColor: "#ffffff",
    mutedColor: "#d4d4d4",
    badgeBg: "#ff3b7f",
    badgeText: "#ffffff",
    fontWeight: 800,
    uppercase: true,
    scrimColor: "#1a1a1a",
  },
  electronics: {
    background: "linear-gradient(135deg, #0f172a 0%, #1e3a8a 100%)",
    accent: "#38bdf8",
    textColor: "#ffffff",
    mutedColor: "#93c5fd",
    badgeBg: "#38bdf8",
    badgeText: "#0f172a",
    fontWeight: 700,
    uppercase: false,
    scrimColor: "#13213f",
  },
  urgent_sale: {
    background: "linear-gradient(135deg, #7f1d1d 0%, #dc2626 100%)",
    accent: "#fde047",
    textColor: "#ffffff",
    mutedColor: "#fecaca",
    badgeBg: "#fde047",
    badgeText: "#7f1d1d",
    fontWeight: 800,
    uppercase: true,
    scrimColor: "#8f2323",
  },
  luxury: {
    background: "linear-gradient(160deg, #0a0a0a 0%, #1c1c1c 100%)",
    accent: "#d4af37",
    textColor: "#f5f5f0",
    mutedColor: "#b8b8ac",
    badgeBg: "#d4af37",
    badgeText: "#0a0a0a",
    fontWeight: 600,
    uppercase: false,
    scrimColor: "#111111",
  },
};

export function getCardStyle(style: string | null | undefined): CardStyle {
  return CARD_STYLES[(style as TelegramPostStyle) || "premium"] ?? CARD_STYLES.premium;
}
