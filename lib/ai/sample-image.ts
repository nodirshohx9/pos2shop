/**
 * Marks a photo that was found on the internet (not sent by the seller) so
 * the caption can say so. A URL fragment needs no DB column: it survives in
 * product_images.image_url and is never sent to the image's server.
 */
const MARKER = "#p2s-sample";

export function markSampleImage(url: string): string {
  return `${url.split("#")[0]}${MARKER}`;
}

export function isSampleImage(url: string | null | undefined): boolean {
  return Boolean(url?.endsWith(MARKER));
}
