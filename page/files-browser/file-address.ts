/** `path` below `folder` as a URL path, or null when it is not inside it. */
export function urlPathBelow(folder: string, path: string): string | null {
  const base = folder.replace(/\\/g, "/").replace(/\/+$/, "");
  const full = path.replace(/\\/g, "/");
  if (!full.startsWith(`${base}/`)) return null;
  return full.slice(base.length + 1).split("/").map(encodeURIComponent).join("/");
}
