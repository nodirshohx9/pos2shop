import type { ShopTheme } from "@/types";

/**
 * Per-theme class tokens consumed by the /shop/* storefront components.
 * All five themes render exactly the same product data — only layout,
 * type, color and spacing differ. Add a new theme by adding an entry here
 * and to lib/constants.ts THEMES.
 */
export interface ThemeTokens {
  page: string;
  font: string;
  header: string;
  headerTitle: string;
  headerSubtitle: string;
  section: string;
  card: string;
  cardImage: string;
  cardTitle: string;
  price: string;
  oldPrice: string;
  badge: string;
  button: string;
  buttonOutline: string;
  accentText: string;
}

export const THEME_TOKENS: Record<ShopTheme, ThemeTokens> = {
  minimal: {
    page: "bg-white text-neutral-900",
    font: "font-sans",
    header: "bg-white border-b border-neutral-200",
    headerTitle: "text-xl font-semibold tracking-tight",
    headerSubtitle: "text-sm text-neutral-500",
    section: "bg-white",
    card: "bg-white border border-neutral-200 hover:border-neutral-400 transition-colors",
    cardImage: "bg-neutral-100",
    cardTitle: "text-sm font-medium text-neutral-900",
    price: "text-base font-semibold text-neutral-900",
    oldPrice: "text-xs text-neutral-400 line-through",
    badge: "bg-neutral-900 text-white",
    button: "bg-neutral-900 text-white hover:bg-neutral-800",
    buttonOutline: "border border-neutral-900 text-neutral-900 hover:bg-neutral-100",
    accentText: "text-neutral-900",
  },
  fashion: {
    page: "bg-white text-neutral-950",
    font: "font-sans",
    header: "bg-white border-b-2 border-neutral-950",
    headerTitle: "text-2xl font-black uppercase tracking-wide",
    headerSubtitle: "text-xs uppercase tracking-widest text-neutral-500",
    section: "bg-white",
    card: "bg-white border border-transparent hover:border-neutral-950 transition-colors",
    cardImage: "bg-neutral-100",
    cardTitle: "text-sm font-semibold uppercase tracking-wide text-neutral-950",
    price: "text-base font-bold text-neutral-950",
    oldPrice: "text-xs text-neutral-400 line-through",
    badge: "bg-red-600 text-white uppercase text-[10px] tracking-wider",
    button: "bg-neutral-950 text-white hover:bg-neutral-800 uppercase tracking-wide",
    buttonOutline: "border-2 border-neutral-950 text-neutral-950 hover:bg-neutral-950 hover:text-white uppercase tracking-wide",
    accentText: "text-red-600",
  },
  premium: {
    page: "bg-neutral-950 text-neutral-100",
    font: "font-serif",
    header: "bg-neutral-950 border-b border-amber-400/20",
    headerTitle: "text-2xl font-semibold tracking-tight text-amber-50",
    headerSubtitle: "text-sm text-amber-200/60",
    section: "bg-neutral-950",
    card: "bg-neutral-900 border border-neutral-800 hover:border-amber-400/50 transition-colors",
    cardImage: "bg-neutral-800",
    cardTitle: "text-sm font-medium text-amber-50",
    price: "text-base font-semibold text-amber-400",
    oldPrice: "text-xs text-neutral-500 line-through",
    badge: "bg-amber-400 text-neutral-950",
    button: "bg-amber-400 text-neutral-950 hover:bg-amber-300 font-medium",
    buttonOutline: "border border-amber-400/60 text-amber-300 hover:bg-amber-400/10",
    accentText: "text-amber-400",
  },
  electronics: {
    page: "bg-slate-50 text-slate-900",
    font: "font-sans",
    header: "bg-white border-b border-slate-200",
    headerTitle: "text-xl font-bold tracking-tight text-slate-900",
    headerSubtitle: "text-sm text-slate-500",
    section: "bg-slate-50",
    card: "bg-white border border-slate-200 hover:shadow-md transition-shadow",
    cardImage: "bg-slate-100",
    cardTitle: "text-sm font-medium text-slate-900",
    price: "text-base font-bold text-blue-600",
    oldPrice: "text-xs text-slate-400 line-through",
    badge: "bg-blue-600 text-white",
    button: "bg-blue-600 text-white hover:bg-blue-700",
    buttonOutline: "border border-blue-600 text-blue-600 hover:bg-blue-50",
    accentText: "text-blue-600",
  },
  universal: {
    page: "bg-neutral-50 text-neutral-900",
    font: "font-sans",
    header: "bg-white border-b border-neutral-200",
    headerTitle: "text-xl font-semibold tracking-tight",
    headerSubtitle: "text-sm text-neutral-500",
    section: "bg-neutral-50",
    card: "bg-white border border-neutral-200 hover:shadow-md transition-shadow",
    cardImage: "bg-neutral-100",
    cardTitle: "text-sm font-medium text-neutral-900",
    price: "text-base font-semibold text-indigo-600",
    oldPrice: "text-xs text-neutral-400 line-through",
    badge: "bg-indigo-600 text-white",
    button: "bg-indigo-600 text-white hover:bg-indigo-700",
    buttonOutline: "border border-indigo-600 text-indigo-600 hover:bg-indigo-50",
    accentText: "text-indigo-600",
  },
  beauty: {
    page: "bg-rose-50 text-neutral-900",
    font: "font-sans",
    header: "bg-white border-b border-rose-100",
    headerTitle: "text-xl font-semibold tracking-tight text-rose-950",
    headerSubtitle: "text-sm text-rose-400",
    section: "bg-rose-50",
    card: "bg-white border border-rose-100 hover:shadow-md transition-shadow",
    cardImage: "bg-rose-100",
    cardTitle: "text-sm font-medium text-neutral-900",
    price: "text-base font-semibold text-rose-500",
    oldPrice: "text-xs text-neutral-400 line-through",
    badge: "bg-rose-400 text-white",
    button: "bg-rose-400 text-white hover:bg-rose-500",
    buttonOutline: "border border-rose-400 text-rose-500 hover:bg-rose-50",
    accentText: "text-rose-500",
  },
};

export function getTheme(theme: string | null | undefined): ThemeTokens {
  return THEME_TOKENS[(theme as ShopTheme) || "universal"] ?? THEME_TOKENS.universal;
}
