import { useState, useEffect, useRef } from "react";
import type { FileNode } from "@rightplace/file-navigator";

const IMAGE_EXTS = new Set([
  "png", "jpg", "jpeg", "gif", "webp", "bmp", "avif", "ico",
]);

const MIME_MAP: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  bmp: "image/bmp",
  avif: "image/avif",
  ico: "image/x-icon",
};

function getExt(name: string) {
  return name.split(".").pop()?.toLowerCase() ?? "";
}

/**
 * Preloads image thumbnails by reading file content through a backend API.
 *
 * @param items - The current folder's children (FileNode[])
 * @param loader - Async function that returns base64-encoded file content for a given file ID.
 *                 Return `null` to skip (e.g. unsupported format).
 * @returns A Map<string, string> of fileId → data URL for use in resolveFileUrl.
 */
export function useThumbnailPreload(
  items: FileNode[],
  loader: (fileId: string) => Promise<string | null>,
) {
  const [cache, setCache] = useState<Map<string, string>>(new Map());
  const cacheRef = useRef<Map<string, string>>(new Map());
  const loadingRef = useRef<Set<string>>(new Set());
  const loaderRef = useRef(loader);
  loaderRef.current = loader;

  useEffect(() => {
    const imageItems = items.filter((item) => {
      if (item.type !== "file") return false;
      const ext = getExt(item.name);
      if (!IMAGE_EXTS.has(ext)) return false;
      if (cacheRef.current.has(item.id)) return false;
      if (loadingRef.current.has(item.id)) return false;
      return true;
    });

    if (imageItems.length === 0) return;

    let cancelled = false;
    let nextIdx = 0;

    const worker = async () => {
      while (!cancelled) {
        const idx = nextIdx++;
        if (idx >= imageItems.length) break;
        const item = imageItems[idx];

        loadingRef.current.add(item.id);
        try {
          const b64 = await loaderRef.current(item.id);
          if (cancelled) break;
          if (b64) {
            const ext = getExt(item.name);
            const mime = MIME_MAP[ext] ?? "image/png";
            cacheRef.current.set(item.id, `data:${mime};base64,${b64}`);
            setCache(new Map(cacheRef.current));
          }
        } catch {
          // Skip failed thumbnails silently
        } finally {
          loadingRef.current.delete(item.id);
        }
      }
    };

    // Launch up to 4 parallel workers
    const count = Math.min(4, imageItems.length);
    for (let i = 0; i < count; i++) {
      worker();
    }

    return () => {
      cancelled = true;
    };
  }, [items]);

  return cache;
}
