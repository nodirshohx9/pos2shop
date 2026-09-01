"use client";

import { useState } from "react";
import Image from "next/image";
import { createClient } from "@/lib/supabase/client";

const MAX_SIZE_BYTES = 4 * 1024 * 1024; // 4MB
const ALLOWED_TYPES = ["image/png", "image/jpeg", "image/webp"];
const MAX_IMAGES = 4;

export function ProductImageUploader({ onChange }: { onChange: (urls: string[]) => void }) {
  const [urls, setUrls] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleFiles(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []).slice(0, MAX_IMAGES - urls.length);
    if (files.length === 0) return;
    setError(null);

    for (const file of files) {
      if (!ALLOWED_TYPES.includes(file.type)) {
        setError("Only PNG, JPEG, or WebP images are allowed.");
        return;
      }
      if (file.size > MAX_SIZE_BYTES) {
        setError("Each image must be smaller than 4MB.");
        return;
      }
    }

    setUploading(true);
    try {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) throw new Error("Please log in first.");

      const newUrls: string[] = [];
      for (const file of files) {
        const ext = file.name.split(".").pop();
        const path = `${user.id}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
        const { error: uploadError } = await supabase.storage.from("product-images").upload(path, file, {
          contentType: file.type,
        });
        if (uploadError) throw uploadError;
        const { data } = supabase.storage.from("product-images").getPublicUrl(path);
        newUrls.push(data.publicUrl);
      }

      const updated = [...urls, ...newUrls].slice(0, MAX_IMAGES);
      setUrls(updated);
      onChange(updated);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setUploading(false);
    }
  }

  function removeAt(i: number) {
    const updated = urls.filter((_, idx) => idx !== i);
    setUrls(updated);
    onChange(updated);
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-3">
        {urls.map((url, i) => (
          <div key={url} className="relative h-24 w-24 overflow-hidden rounded-lg border border-neutral-200">
            <Image src={url} alt="" fill className="object-cover" unoptimized />
            <button
              type="button"
              onClick={() => removeAt(i)}
              className="absolute right-1 top-1 rounded-full bg-black/70 px-1.5 text-xs text-white"
            >
              ✕
            </button>
          </div>
        ))}
        {urls.length < MAX_IMAGES && (
          <label className="flex h-24 w-24 cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-neutral-300 text-xs text-neutral-400 hover:border-neutral-400">
            <input type="file" accept="image/png,image/jpeg,image/webp" multiple className="hidden" onChange={handleFiles} />
            <span>{uploading ? "..." : "+ Upload"}</span>
          </label>
        )}
      </div>
      {error && <p className="text-xs text-red-600">{error}</p>}
      <p className="text-xs text-neutral-400">Up to {MAX_IMAGES} images, PNG/JPEG/WebP, 4MB max each.</p>
    </div>
  );
}
