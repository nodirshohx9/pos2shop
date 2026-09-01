import { getFileUrl } from "./api";
import type { TgMessage, TgPhotoSize } from "./types";

/**
 * Picks a reasonably sized image (Telegram's `photo` array is sorted
 * smallest-to-largest). The absolute largest variant is frequently
 * 1280px+ and not worth the extra weight for a product thumbnail/gallery —
 * the second-largest (~800px on most uploads) is plenty, with the largest
 * kept as a fallback for small photos.
 */
export function pickPhotoSize(sizes: TgPhotoSize[]): TgPhotoSize {
  return sizes.length >= 2 ? sizes[sizes.length - 2] : sizes[sizes.length - 1];
}

export async function resolveMessagePhotoUrl(message: TgMessage): Promise<string | null> {
  if (!message.photo || message.photo.length === 0) return null;
  const chosen = pickPhotoSize(message.photo);
  try {
    return await getFileUrl(chosen.file_id);
  } catch {
    return null;
  }
}
