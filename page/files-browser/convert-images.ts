// "Convert" of the image menu: the original is read, the shared converter makes the new image, and it is
// saved beside the original as a new file. The original stays, and no file is ever written over.

import type { AppletCtx } from "@rightplace/applet-sdk/v2";
import type { ConvertJob, ImageSource } from "../vendor/@rightplace/image-converter/index.js";
import { pathDirname, pathJoin } from "../host-stubs/path-utils.js";
import { extensionOf } from "./open-with.js";

const IMAGES = new Set(["png", "jpg", "jpeg", "webp", "gif", "bmp", "avif", "svg", "heic", "tif", "tiff"]);
export const isConvertible = (name: string): boolean => name.includes(".") && IMAGES.has(extensionOf(name));

/** The most a call of this Applet's backend carries, with room for the paths beside the data. */
const MOST_BASE64 = 16 * 1024 * 1024 - 16 * 1024;
const MOST_TRIES = 20;

interface Files {
  listEntries(args: { path: string; basePath: string; depth?: number }): Promise<Array<{ name: string }>>;
  readFileBase64(args: { path: string; basePath: string }): Promise<string>;
  writeFileBase64(args: { path: string; basePath: string; dataBase64: string; overwrite: boolean }): Promise<void>;
}

/** `path` below `folder` as a URL path, or null when it is not inside it. */
export function urlPathBelow(folder: string, path: string): string | null {
  const slashes = (value: string) => value.replace(/\\/g, "/");
  const base = slashes(folder).replace(/\/+$/, "");
  const full = slashes(path);
  return full.startsWith(`${base}/`) ? full.slice(base.length + 1).split("/").map(encodeURIComponent).join("/") : null;
}

/** An original, by its address in the folder: a large photo does not fit through the backend. */
export async function readOriginal(ctx: AppletCtx, files: Files, folder: string, path: string): Promise<ImageSource> {
  const below = urlPathBelow(folder, path);
  const base = below === null ? null : await Promise.resolve(ctx.sdk.fileUrls?.base()).catch(() => null);
  if (base) {
    const answer = await fetch(`${base.baseUrl.replace(/\/$/, "")}/${below}`, { cache: "no-store" });
    if (!answer.ok) throw new Error(`the original could not be read (${answer.status})`);
    return answer.blob();
  }
  return { base64: await files.readFileBase64({ path, basePath: folder }) };
}

/** A name every computer can hold: what the person typed may have a slash in it. */
export function safeName(name: string): string {
  // eslint-disable-next-line no-control-regex
  const plain = name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "-").replace(/^[. ]+/, "").trim();
  return plain || "image";
}

/** `name`, or with the first number that is free: "photo 2.webp". Names that differ in case only are one file on most computers. */
export function freeName(name: string, taken: readonly string[]): string {
  const key = (value: string) => value.normalize("NFC").toLowerCase();
  const used = new Set(taken.map(key));
  const dot = name.lastIndexOf(".");
  const [stem, extension] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ""];
  let free = name;
  for (let number = 2; used.has(key(free)); number += 1) free = `${stem} ${number}${extension}`;
  return free;
}

/** Saves `base64` as a new file in `directory` and answers its name. */
export async function saveNew(files: Files, folder: string, directory: string, wanted: string, base64: string): Promise<string> {
  if (base64.length > MOST_BASE64) throw new Error("the converted image is larger than 12 MB. Choose a smaller size or quality");
  let tried = "";
  let failure: unknown;
  for (let tries = 0; tries < MOST_TRIES; tries += 1) {
    const there = (await files.listEntries({ path: directory, basePath: folder, depth: 1 })).map((entry) => entry.name);
    const name = freeName(safeName(wanted), there);
    // The same name is still free: it was not another program that was quicker, so the failure is told.
    if (name === tried) break;
    tried = name;
    try {
      await files.writeFileBase64({ path: pathJoin(directory, name), basePath: folder, dataBase64: base64, overwrite: false });
      return name;
    } catch (error) {
      failure = error;
    }
  }
  throw failure;
}

export interface Converted {
  made: string[];
  failed: Array<{ name: string; reason: string }>;
}

function reasonOf(error: unknown): string {
  const body = (error as { error?: unknown } | null)?.error ?? error;
  const message = (body as { message?: unknown } | null)?.message;
  return typeof message === "string" && message ? message : typeof body === "string" && body ? body : "it could not be converted";
}

/** Converts one after another: a photo takes a lot of memory while it is open. */
export async function convertImages(
  ctx: AppletCtx,
  files: Files,
  folder: string,
  jobs: readonly ConvertJob[],
  onNext: (done: number) => void,
): Promise<Converted> {
  const { convertItem, blobToBase64 } = await import("../vendor/@rightplace/image-converter/index.js");
  const result: Converted = { made: [], failed: [] };
  for (const [at, job] of jobs.entries()) {
    onNext(at);
    try {
      const { blob, fileName } = await convertItem(await readOriginal(ctx, files, folder, job.id), job);
      result.made.push(await saveNew(files, folder, pathDirname(job.id), fileName, await blobToBase64(blob)));
    } catch (error) {
      console.warn("[local-folder] not converted:", job.name, error);
      result.failed.push({ name: job.name, reason: reasonOf(error) });
    }
  }
  return result;
}

/** What the page says at the end. */
export function convertedText({ made, failed }: Converted): string {
  const good = made.length === 0 ? "" : made.length === 1 ? `Saved ${made[0]}.` : `Saved ${made.length} converted images.`;
  const bad = failed.length === 0 ? ""
    : failed.length === 1 ? `${failed[0].name} was not converted: ${failed[0].reason.replace(/\.$/, "")}.`
      : `${failed.length} images were not converted: ${failed.map((one) => one.name).join(", ")}.`;
  return [good, bad].filter(Boolean).join(" ");
}
