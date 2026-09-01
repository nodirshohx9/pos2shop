import type { SupabaseClient } from "@supabase/supabase-js";
import { getResolvedAiConfig } from "./settings";
import { callTextAi, stripJsonFence } from "./text-client";
import { extractSellerFacts, sanitizeMarketingList, sanitizeMarketingText } from "./marketing-guardrails";
import type { Product } from "@/types";

export interface WebsiteCopyInput {
  name: string;
  price: number | null;
  oldPrice: number | null;
  currency: string;
  description: string | null;
  category: string | null;
  sizes: string[];
  colors: string[];
  deliveryInfo: string | null;
  paymentInfo: string | null;
  brandName: string | null;
  ctaText: string | null;
}

export interface WebsiteCopy {
  headline: string;
  tagline: string;
  description: string;
  features: string[];
  faq: { question: string; answer: string }[];
  deliverySection: string;
  ctaText: string;
  provider: string;
}

const SYSTEM_PROMPT = `You write concise, honest e-commerce product page copy for a small Telegram-based seller in Uzbekistan.

Return ONLY a JSON object of this exact shape, no markdown:
{
  "headline": string,
  "tagline": string,
  "description": string,
  "features": string[],
  "faq": [{"question": string, "answer": string}],
  "deliverySection": string,
  "ctaText": string
}

STRICT RULES:
- Never invent facts: no price, material, size, stock, warranty, authenticity, or delivery claims beyond what's given.
- If delivery info isn't given, deliverySection should be a neutral "Contact seller for delivery details" style line, not a promise.
- features: 3-5 short, true, non-fabricated selling points (can be about presentation/value, not invented specs).
- faq: 2-4 realistic questions a buyer would ask, answered only using given info (say "Contact the seller" when info isn't given).
- Keep the seller's language (don't translate).
- Output valid JSON only.`;

function mockWebsiteCopy(input: WebsiteCopyInput): WebsiteCopy {
  const brand = input.brandName ? `${input.brandName} — ` : "";
  const headline = `${brand}${input.name}`;
  const tagline = input.category ? `${input.category} bo'limidan tanlangan mahsulot` : "Sifatli tanlov, ishonchli xarid";

  const featureList: string[] = [];
  if (input.sizes.length) featureList.push(`Mavjud o'lchamlar: ${input.sizes.join(", ")}`);
  if (input.colors.length) featureList.push(`Ranglar: ${input.colors.join(", ")}`);
  if (input.oldPrice && input.price && input.oldPrice > input.price) {
    const off = Math.round(((input.oldPrice - input.price) / input.oldPrice) * 100);
    featureList.push(`${off}% chegirma bilan`);
  }
  if (input.deliveryInfo) featureList.push(input.deliveryInfo);
  if (input.paymentInfo) featureList.push(input.paymentInfo);
  if (featureList.length === 0) featureList.push("Ishonchli sotuvchidan to'g'ridan-to'g'ri xarid");

  const faq: { question: string; answer: string }[] = [
    {
      question: "Buyurtma qanday beriladi?",
      answer: `"${input.ctaText || "Buyurtma berish"}" tugmasini bosing yoki sotuvchiga to'g'ridan-to'g'ri yozing.`,
    },
  ];
  if (input.deliveryInfo) {
    faq.push({ question: "Yetkazib berish qanday amalga oshiriladi?", answer: input.deliveryInfo });
  } else {
    faq.push({ question: "Yetkazib berish qanday amalga oshiriladi?", answer: "Yetkazib berish tafsilotlari uchun sotuvchiga murojaat qiling." });
  }
  if (input.sizes.length) {
    faq.push({ question: "Qanday o'lchamlar mavjud?", answer: `Mavjud o'lchamlar: ${input.sizes.join(", ")}.` });
  }

  return {
    headline,
    tagline,
    description: input.description || `${input.name} haqida batafsil ma'lumot uchun sotuvchiga murojaat qiling.`,
    features: featureList.slice(0, 5),
    faq,
    deliverySection: input.deliveryInfo || "Yetkazib berish tafsilotlari uchun sotuvchiga murojaat qiling.",
    ctaText: input.ctaText || "Buyurtma berish",
    provider: "mock",
  };
}

function coerceCopy(raw: unknown, fallback: WebsiteCopy): WebsiteCopy {
  if (!raw || typeof raw !== "object") return fallback;
  const r = raw as Record<string, unknown>;
  return {
    headline: typeof r.headline === "string" && r.headline ? r.headline : fallback.headline,
    tagline: typeof r.tagline === "string" && r.tagline ? r.tagline : fallback.tagline,
    description: typeof r.description === "string" && r.description ? r.description : fallback.description,
    features: Array.isArray(r.features) && r.features.length ? r.features.filter((f) => typeof f === "string") : fallback.features,
    faq:
      Array.isArray(r.faq) && r.faq.length
        ? r.faq
            .filter((f): f is { question: unknown; answer: unknown } => typeof f === "object" && f !== null)
            .map((f) => ({ question: String(f.question ?? ""), answer: String(f.answer ?? "") }))
            .filter((f) => f.question && f.answer)
        : fallback.faq,
    deliverySection: typeof r.deliverySection === "string" && r.deliverySection ? r.deliverySection : fallback.deliverySection,
    ctaText: typeof r.ctaText === "string" && r.ctaText ? r.ctaText : fallback.ctaText,
    provider: fallback.provider,
  };
}

export async function generateWebsiteCopy(input: WebsiteCopyInput): Promise<WebsiteCopy> {
  const config = await getResolvedAiConfig();
  const fallback = mockWebsiteCopy(input);

  let result = fallback;
  if (config.textProvider !== "mock") {
    const userPrompt = JSON.stringify(input);
    const raw = await callTextAi(config, SYSTEM_PROMPT, userPrompt);
    if (raw) {
      try {
        const parsed = JSON.parse(stripJsonFence(raw));
        result = { ...coerceCopy(parsed, fallback), provider: config.textProvider };
      } catch {
        result = fallback;
      }
    }
  }

  // Guardrail: strip any unverified factual claims regardless of provider.
  const facts = extractSellerFacts([input.description, input.deliveryInfo, input.paymentInfo]);
  const desc = sanitizeMarketingText(result.description, facts);
  const feats = sanitizeMarketingList(result.features, facts);
  const delivery = sanitizeMarketingText(result.deliverySection, facts);

  return {
    ...result,
    description: desc.text || fallback.description,
    features: feats.items.length ? feats.items : fallback.features,
    deliverySection: delivery.text || fallback.deliverySection,
  };
}

/** Generates and persists website copy for a product, logging the attempt. */
export async function generateAndSaveWebsiteCopy(db: SupabaseClient, product: Product, template: string): Promise<WebsiteCopy> {
  const input: WebsiteCopyInput = {
    name: product.name,
    price: product.price,
    oldPrice: product.old_price,
    currency: product.currency,
    description: product.description,
    category: product.category,
    sizes: product.sizes,
    colors: product.colors,
    deliveryInfo: product.delivery_info,
    paymentInfo: product.payment_info,
    brandName: product.brand_name,
    ctaText: product.cta_text,
  };

  await db.from("generation_jobs").insert({ product_id: product.id, job_type: "website", status: "running", input });

  let copy: WebsiteCopy;
  try {
    copy = await generateWebsiteCopy(input);
  } catch (err) {
    await db
      .from("generation_jobs")
      .update({ status: "failed", error: (err as Error).message, completed_at: new Date().toISOString() })
      .eq("product_id", product.id)
      .eq("job_type", "website");
    throw err;
  }

  await db.from("generation_jobs").insert({
    product_id: product.id,
    job_type: "website",
    status: "ready",
    provider: copy.provider,
    input,
    output: copy,
    completed_at: new Date().toISOString(),
  });

  await db.from("generated_websites").upsert(
    {
      product_id: product.id,
      template,
      headline: copy.headline,
      tagline: copy.tagline,
      description: copy.description,
      features: copy.features,
      faq: copy.faq,
      delivery_section: copy.deliverySection,
      cta_text: copy.ctaText,
      status: "ready",
      updated_at: new Date().toISOString(),
    },
    { onConflict: "product_id" }
  );

  return copy;
}
