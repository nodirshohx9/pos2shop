/**
 * Per-generation timing log, spanning the WHOLE user-visible pipeline —
 * from "✨ Mahsulot tayyorlanmoqda..." through to the Telegram preview
 * actually landing in the seller's chat — under one shared id, so a real
 * hang can be pinpointed to the exact stage from the logs alone:
 *
 *   [generation#123] started +0ms
 *   [generation#123] product loaded +12ms
 *   [generation#123] research started +14ms
 *   [generation#123] research completed +1800ms
 *   [generation#123] gemini caption started +1801ms
 *   [generation#123] preview renderer started +1801ms
 *   [generation#123] preview renderer completed +1850ms
 *   [generation#123] gemini caption completed +3400ms
 *   [generation#123] telegram preview send started +3401ms
 *   [generation#123] telegram preview sent +3820ms
 *   [generation#123] completed +3820ms
 */
export interface GenerationTimer {
  readonly id: number;
  mark(label: string): void;
}

let counter = 0;

export function startGenerationTimer(): GenerationTimer {
  const id = ++counter;
  const start = Date.now();
  return {
    id,
    mark(label: string) {
      console.log(`[generation#${id}] ${label} +${Date.now() - start}ms`);
    },
  };
}
