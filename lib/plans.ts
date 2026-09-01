import type { Plan, ShopTheme } from "@/types";

export interface PlanLimits {
  label: string;
  maxProducts: number; // Infinity = unlimited
  branding: boolean; // show "Powered by Post2Shop"
  aiDescriptions: boolean;
  analytics: "basic" | "advanced";
  themes: ShopTheme[];
  customDomain: boolean;
}

export const PLAN_LIMITS: Record<Plan, PlanLimits> = {
  free: {
    label: "Free",
    maxProducts: 10,
    branding: true,
    aiDescriptions: false,
    analytics: "basic",
    themes: ["minimal", "universal"],
    customDomain: false,
  },
  pro: {
    label: "Pro",
    maxProducts: Infinity,
    branding: false,
    aiDescriptions: true,
    analytics: "basic",
    themes: ["minimal", "fashion", "premium", "electronics", "beauty", "universal"],
    customDomain: false,
  },
  business: {
    label: "Business",
    maxProducts: Infinity,
    branding: false,
    aiDescriptions: true,
    analytics: "advanced",
    themes: ["minimal", "fashion", "premium", "electronics", "beauty", "universal"],
    customDomain: true,
  },
};

export function getPlanLimits(plan: Plan): PlanLimits {
  return PLAN_LIMITS[plan] ?? PLAN_LIMITS.free;
}

export function canAddProduct(plan: Plan, currentProductCount: number): boolean {
  return currentProductCount < getPlanLimits(plan).maxProducts;
}

export function canUseTheme(plan: Plan, theme: ShopTheme): boolean {
  return getPlanLimits(plan).themes.includes(theme);
}
