import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatMoney(amount: number | null, currency: string | null): string {
  if (amount === null) return "Narx ko'rsatilmagan";
  const formatted = amount.toLocaleString("en-US");
  return `${formatted} ${currency ?? ""}`.trim();
}

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" });
}
