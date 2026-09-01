/**
 * Prevents AI-generated marketing copy (website copy, Telegram captions)
 * from asserting facts the seller never provided. AI may write persuasive
 * copy around real facts, but must never invent: authenticity/originality,
 * warranty, country of manufacture / material, or delivery promises.
 *
 * This is a guardrail on top of prompt instructions, not a replacement for
 * them — the prompt tells the model not to invent these; this function
 * strips any sentence that does it anyway.
 */

export interface SellerFacts {
  mentionsOriginal: boolean;
  mentionsWarranty: boolean;
  mentionsMaterialOrOrigin: boolean;
  deliveryAvailable: boolean;
}

/** Derives what the seller actually said, from their raw text fields. */
export function extractSellerFacts(sourceTexts: (string | null | undefined)[]): SellerFacts {
  const combined = sourceTexts.filter(Boolean).join("\n").toLowerCase();
  return {
    mentionsOriginal: /\boriginal\b|original(?:i|dir)?\b|подлинн|оригинал/i.test(combined),
    mentionsWarranty: /warranty|kafolat|гаранти/i.test(combined),
    mentionsMaterialOrOrigin: /made in|leather|cotton|silk|charm|teri|paxta|ipak|made of|материал/i.test(combined),
    deliveryAvailable: /dostavka|yetkazib|delivery|достав/i.test(combined),
  };
}

interface ForbiddenClaim {
  pattern: RegExp;
  requires: keyof SellerFacts;
  label: string;
}

const FORBIDDEN_CLAIMS: ForbiddenClaim[] = [
  { pattern: /\b100%\s*original\b|original(?:i)?\s*mahsulot|подлинн(?:ый|ость)/i, requires: "mentionsOriginal", label: "authenticity claim" },
  { pattern: /\bwarranty\b|\bkafolat\b|\bгаранти/i, requires: "mentionsWarranty", label: "warranty claim" },
  { pattern: /\bmade in\s+\w+/i, requires: "mentionsMaterialOrOrigin", label: "country-of-origin claim" },
  { pattern: /\bfree delivery\b|bepul (?:yetkazib|dostavka)|бесплатн\w* доставк/i, requires: "deliveryAvailable", label: "free-delivery claim" },
];

/**
 * Removes any sentence/line asserting a forbidden claim the seller didn't
 * back up. Operates per-line so it's safe to run on both a single caption
 * and multi-paragraph website copy.
 */
export function sanitizeMarketingText(text: string, facts: SellerFacts): { text: string; removedClaims: string[] } {
  const removedClaims: string[] = [];
  const lines = text.split("\n");

  const cleaned = lines.filter((line) => {
    for (const claim of FORBIDDEN_CLAIMS) {
      if (claim.pattern.test(line) && !facts[claim.requires]) {
        removedClaims.push(claim.label);
        return false;
      }
    }
    return true;
  });

  return { text: cleaned.join("\n"), removedClaims };
}

export function sanitizeMarketingList(items: string[], facts: SellerFacts): { items: string[]; removedClaims: string[] } {
  const removedClaims: string[] = [];
  const items2 = items.filter((item) => {
    for (const claim of FORBIDDEN_CLAIMS) {
      if (claim.pattern.test(item) && !facts[claim.requires]) {
        removedClaims.push(claim.label);
        return false;
      }
    }
    return true;
  });
  return { items: items2, removedClaims };
}
