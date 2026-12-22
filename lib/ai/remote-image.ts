const MAX_BYTES = 5 * 1024 * 1024;

export interface FetchedImage {
  data: Buffer;
  mimeType: "image/jpeg" | "image/png";
  width: number;
  height: number;
}

/** Reads the real format and size from the bytes — headers and file extensions lie. */
function inspect(data: Buffer): Omit<FetchedImage, "data"> | null {
  if (data.length > 24 && data.readUInt32BE(0) === 0x89504e47) {
    return { mimeType: "image/png", width: data.readUInt32BE(16), height: data.readUInt32BE(20) };
  }
  if (data.length > 4 && data[0] === 0xff && data[1] === 0xd8) {
    let i = 2;
    while (i + 9 < data.length) {
      if (data[i] !== 0xff) return null;
      const marker = data[i + 1];
      // Start-of-frame markers carry the dimensions.
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        return { mimeType: "image/jpeg", width: data.readUInt16BE(i + 7), height: data.readUInt16BE(i + 5) };
      }
      i += marker === 0xff ? 1 : 2 + data.readUInt16BE(i + 2);
    }
  }
  return null;
}

/** Only ordinary public https hosts — search results are untrusted URLs. */
function isPublicHttps(url: string): boolean {
  try {
    const { protocol, hostname } = new URL(url);
    return protocol === "https:" && hostname.includes(".") && !/^[\d.]+$|^\[|\.local$|\.internal$/.test(hostname);
  } catch {
    return false;
  }
}

/** Downloads a jpg/png of at most 5MB; null on anything else (webp and friends can't be rendered by the preview card). */
export async function fetchImage(url: string, timeoutMs: number): Promise<FetchedImage | null> {
  if (!isPublicHttps(url)) return null;
  try {
    const res = await fetch(url, {
      headers: { "user-agent": "Mozilla/5.0 (compatible; Post2Shop/1.0)", accept: "image/jpeg,image/png" },
      signal: AbortSignal.timeout(Math.max(1, timeoutMs)),
    });
    if (!res.ok || Number(res.headers.get("content-length") ?? 0) > MAX_BYTES) return null;
    if (!/^image\/(jpe?g|png)/i.test(res.headers.get("content-type") ?? "")) return null;
    const data = Buffer.from(await res.arrayBuffer());
    if (data.length === 0 || data.length > MAX_BYTES) return null;
    const info = inspect(data);
    return info ? { data, ...info } : null;
  } catch {
    return null;
  }
}
