// Canvas-based image conversion pipeline of the shared image converter.
// Runs entirely inside the app's own web view (WebKit on macOS, WebView2 on
// Windows, WebKitGTK on Linux), which decides the formats it can encode: decode →
// rotate/flip → resize → filters → encode. Same code path powers the live
// preview (in-memory blob) and the final convert, whose bytes the Applet stores itself.
// No cropping — whole-image ops only.
// First written for the WordPress media page (2026-07-02).

export type ConvertFormat = "webp" | "jpeg" | "png";

export type ConvertResize =
  | { mode: "none" }
  | { mode: "percent"; percent: number }
  | { mode: "fit"; width: number; height: number };

export interface ConvertSettings {
  format: ConvertFormat;
  /** 1–100. Applies to webp/jpeg only (png is lossless). */
  quality: number;
  resize: ConvertResize;
  rotate: 0 | 90 | 180 | 270;
  flipH: boolean;
  flipV: boolean;
  grayscale: boolean;
  sepia: boolean;
  invert: boolean;
  /** 50–150, 100 = neutral. */
  brightness: number;
  contrast: number;
  saturation: number;
}

export const DEFAULT_CONVERT_SETTINGS: ConvertSettings = {
  format: "webp",
  quality: 82,
  resize: { mode: "none" },
  rotate: 0,
  flipH: false,
  flipV: false,
  grayscale: false,
  sepia: false,
  invert: false,
  brightness: 100,
  contrast: 100,
  saturation: 100,
};

export const FORMAT_MIME: Record<ConvertFormat, string> = {
  webp: "image/webp",
  jpeg: "image/jpeg",
  png: "image/png",
};

export const FORMAT_EXT: Record<ConvertFormat, string> = {
  webp: "webp",
  jpeg: "jpg",
  png: "png",
};

export const FORMAT_LABEL: Record<ConvertFormat, string> = {
  webp: "WebP",
  jpeg: "JPEG",
  png: "PNG",
};

export function cannotMakeFormatText(format: ConvertFormat): string {
  return `${FORMAT_LABEL[format]} images cannot be made on this computer.`;
}

/**
 * Encode the canvas. A web view that cannot encode the asked type answers
 * `toBlob` with a PNG and no error, so the type that came back is what counts.
 */
async function encodeCanvas(canvas: HTMLCanvasElement, format: ConvertFormat, quality?: number): Promise<Blob> {
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, FORMAT_MIME[format], quality));
  if (!blob) throw new Error(`Encode failed (${FORMAT_MIME[format]})`);
  if (blob.type !== FORMAT_MIME[format]) throw new Error(cannotMakeFormatText(format));
  return blob;
}

/** Whether this web view can make images of `format`. */
export async function canMakeFormat(format: ConvertFormat): Promise<boolean> {
  const canvas = document.createElement("canvas");
  canvas.width = 1;
  canvas.height = 1;
  try {
    await encodeCanvas(canvas, format);
    return true;
  } catch {
    return false;
  }
}

/** MIME for decoding a staged source file, from its extension. */
export function mimeFromExt(ext: string): string {
  const e = ext.toLowerCase();
  const map: Record<string, string> = {
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    png: "image/png",
    gif: "image/gif",
    webp: "image/webp",
    bmp: "image/bmp",
    avif: "image/avif",
    svg: "image/svg+xml",
    ico: "image/x-icon",
  };
  return map[e] ?? "application/octet-stream";
}

/**
 * Decode base64 image bytes into a drawable element. HTMLImageElement (not
 * createImageBitmap) so SVG sources rasterize too. Animated GIFs flatten to
 * their first frame — a documented canvas limitation surfaced in the UI.
 */
export async function decodeImage(
  base64: string,
  mime: string,
): Promise<HTMLImageElement> {
  const img = new Image();
  img.src = `data:${mime};base64,${base64}`;
  await img.decode();
  return img;
}

/** Build the ctx.filter string; empty string when everything is neutral. */
function buildFilter(s: ConvertSettings): string {
  const parts: string[] = [];
  if (s.grayscale) parts.push("grayscale(1)");
  if (s.sepia) parts.push("sepia(1)");
  if (s.invert) parts.push("invert(1)");
  if (s.brightness !== 100) parts.push(`brightness(${s.brightness / 100})`);
  if (s.contrast !== 100) parts.push(`contrast(${s.contrast / 100})`);
  if (s.saturation !== 100) parts.push(`saturate(${s.saturation / 100})`);
  return parts.join(" ");
}

/** One colour step: a row per channel of [r, g, b, offset], values 0 to 255. */
type ColorStep = readonly (readonly [number, number, number, number])[];

/** The steps of `buildFilter`, in its order, with the numbers of the CSS filter functions. */
function colorSteps(s: ConvertSettings): ColorStep[] {
  const steps: ColorStep[] = [];
  const same = (scale: number, offset: number): ColorStep => [[scale, 0, 0, offset], [0, scale, 0, offset], [0, 0, scale, offset]];
  if (s.grayscale) {
    const gray = [0.2126, 0.7152, 0.0722, 0] as const;
    steps.push([gray, gray, gray]);
  }
  if (s.sepia) steps.push([[0.393, 0.769, 0.189, 0], [0.349, 0.686, 0.168, 0], [0.272, 0.534, 0.131, 0]]);
  if (s.invert) steps.push(same(-1, 255));
  if (s.brightness !== 100) steps.push(same(s.brightness / 100, 0));
  if (s.contrast !== 100) steps.push(same(s.contrast / 100, 127.5 * (1 - s.contrast / 100)));
  if (s.saturation !== 100) {
    const k = s.saturation / 100;
    steps.push([
      [0.213 + 0.787 * k, 0.715 - 0.715 * k, 0.072 - 0.072 * k, 0],
      [0.213 - 0.213 * k, 0.715 + 0.285 * k, 0.072 - 0.072 * k, 0],
      [0.213 - 0.213 * k, 0.715 - 0.715 * k, 0.072 + 0.928 * k, 0],
    ]);
  }
  return steps;
}

/** Applies the colour settings to RGBA bytes in place. What is transparent stays so. */
export function adjustPixels(data: Uint8ClampedArray, settings: ConvertSettings): void {
  const steps = colorSteps(settings);
  if (steps.length === 0) return;
  const clamp = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v);
  for (let i = 0; i < data.length; i += 4) {
    let r = data[i], g = data[i + 1], b = data[i + 2];
    for (const [x, y, z] of steps) {
      const nr = clamp(x[0] * r + x[1] * g + x[2] * b + x[3]);
      const ng = clamp(y[0] * r + y[1] * g + y[2] * b + y[3]);
      const nb = clamp(z[0] * r + z[1] * g + z[2] * b + z[3]);
      r = nr; g = ng; b = nb;
    }
    data[i] = r; data[i + 1] = g; data[i + 2] = b;
  }
}

/** Rows read at a time, so a large photo is not held in memory twice. */
const STRIP_ROWS = 512;

function adjustCanvas(ctx: CanvasRenderingContext2D, width: number, height: number, settings: ConvertSettings): void {
  for (let y = 0; y < height; y += STRIP_ROWS) {
    const strip = ctx.getImageData(0, y, width, Math.min(STRIP_ROWS, height - y));
    adjustPixels(strip.data, settings);
    ctx.putImageData(strip, 0, y);
  }
}

/** Aspect-preserving target size. Never upscales. */
function targetSize(
  srcW: number,
  srcH: number,
  resize: ConvertResize,
): { w: number; h: number } {
  if (resize.mode === "percent") {
    const f = Math.min(Math.max(resize.percent, 1), 100) / 100;
    return { w: Math.max(1, Math.round(srcW * f)), h: Math.max(1, Math.round(srcH * f)) };
  }
  if (resize.mode === "fit") {
    const maxW = Math.max(1, resize.width);
    const maxH = Math.max(1, resize.height);
    const f = Math.min(maxW / srcW, maxH / srcH, 1); // clamp: no upscale
    return { w: Math.max(1, Math.round(srcW * f)), h: Math.max(1, Math.round(srcH * f)) };
  }
  return { w: srcW, h: srcH };
}

export interface ConvertResult {
  blob: Blob;
  width: number;
  height: number;
}

/**
 * Run the full pipeline on a decoded image. Order: rotate/flip → resize →
 * filters → encode. JPEG paints a white backdrop first (canvas default would
 * flatten alpha onto black).
 */
export async function convertImage(
  img: HTMLImageElement,
  settings: ConvertSettings,
): Promise<ConvertResult> {
  const srcW = img.naturalWidth;
  const srcH = img.naturalHeight;
  if (!srcW || !srcH) throw new Error("Image has no dimensions");

  const { w: scaledW, h: scaledH } = targetSize(srcW, srcH, settings.resize);
  const quarterTurn = settings.rotate === 90 || settings.rotate === 270;
  const outW = quarterTurn ? scaledH : scaledW;
  const outH = quarterTurn ? scaledW : scaledH;

  const canvas = document.createElement("canvas");
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D context unavailable");

  const filter = buildFilter(settings);
  // WebKit (macOS) has no canvas filter and ignores one without an error: there the colours are
  // worked out here, after drawing.
  const ownColors = filter !== "" && !("filter" in (ctx as object));
  const whiteBackdrop = () => {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, outW, outH);
  };
  // The settings change the picture, not the backdrop, so then the backdrop comes last.
  if (settings.format === "jpeg" && !ownColors) whiteBackdrop();
  if (filter && !ownColors) ctx.filter = filter;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";

  // Rotate/flip around the output center, then draw the scaled image centered.
  ctx.translate(outW / 2, outH / 2);
  if (settings.rotate) ctx.rotate((settings.rotate * Math.PI) / 180);
  ctx.scale(settings.flipH ? -1 : 1, settings.flipV ? -1 : 1);
  ctx.drawImage(img, -scaledW / 2, -scaledH / 2, scaledW, scaledH);

  if (ownColors) {
    adjustCanvas(ctx, outW, outH, settings);
    if (settings.format === "jpeg") {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = "destination-over";
      whiteBackdrop();
    }
  }

  const quality =
    settings.format === "png"
      ? undefined
      : Math.min(Math.max(settings.quality, 1), 100) / 100;

  const blob = await encodeCanvas(canvas, settings.format, quality);

  return { blob, width: outW, height: outH };
}

/** Blob → raw base64 (no data-URL prefix). */
export async function blobToBase64(blob: Blob): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error ?? new Error("FileReader failed"));
    r.readAsDataURL(blob);
  });
  const comma = dataUrl.indexOf(",");
  return comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl;
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

/** An original, as the Applet has it: its bytes in base64, or a Blob (better for a large file). */
export type ImageSource = { base64: string } | Blob;

export interface OpenedImage {
  img: HTMLImageElement;
  /** Address of the original for an `<img>`. */
  src: string;
  bytes: number;
  /** Frees what a Blob's address holds. */
  dispose: () => void;
}

function extOf(name: string): string {
  return name.split(".").pop()?.toLowerCase() ?? "";
}

/** Decode an original. `name` says its type where the source does not. */
export async function openImage(source: ImageSource, name: string): Promise<OpenedImage> {
  const mime = mimeFromExt(extOf(name));
  if (source instanceof Blob) {
    // A fetched local file may come without its type, and an SVG opens only with it.
    const typed = source.type.startsWith("image/") || !mime.startsWith("image/") ? source : source.slice(0, source.size, mime);
    const src = URL.createObjectURL(typed);
    const dispose = () => URL.revokeObjectURL(src);
    const img = new Image();
    img.src = src;
    try {
      await img.decode();
    } catch (error) {
      dispose();
      throw error;
    }
    return { img, src, bytes: source.size, dispose };
  }
  const img = await decodeImage(source.base64, mime);
  return { img, src: `data:${mime};base64,${source.base64}`, bytes: Math.floor((source.base64.length * 3) / 4), dispose: () => {} };
}

/** The converted file's name: the new or the old base name with the new format's extension. */
export function convertedName(name: string, settings: ConvertSettings, filename?: string): string {
  const dot = name.lastIndexOf(".");
  return `${filename ?? (dot > 0 ? name.slice(0, dot) : name)}.${FORMAT_EXT[settings.format]}`;
}

/** Convert one original as the window's job says. */
export async function convertItem(
  source: ImageSource,
  job: { name: string; settings: ConvertSettings; filename?: string },
): Promise<ConvertResult & { fileName: string }> {
  const opened = await openImage(source, job.name);
  try {
    return { ...(await convertImage(opened.img, job.settings)), fileName: convertedName(job.name, job.settings, job.filename) };
  } finally {
    opened.dispose();
  }
}
