// "Convert" with a utility of the type `rightplace.image-convert@1` (applet.json `uses`): this Applet
// lists the installed ones, opens the one chosen, gives it the originals and saves what it makes beside
// each original as a new file.

import type { AppletCtx } from "@rightplace/applet-sdk/v2";
import { pathDirname } from "../host-stubs/path-utils.js";
import { readOriginal, saveNew, type Converted } from "./convert-images.js";

export const IMAGE_CONVERTER_TYPE = "rightplace.image-convert@1";

type Files = Parameters<typeof saveNew>[0];
export interface Picture {
  path: string;
  name: string;
  size?: number;
}

interface Answer {
  failed?: Array<{ name: string; reason: string }>;
}

async function asBlob(source: Blob | { base64: string }): Promise<Blob> {
  if (source instanceof Blob) return source;
  const bytes = Uint8Array.from(atob(source.base64), (char) => char.charCodeAt(0));
  return new Blob([bytes]);
}

/** Opens `applet` on the pictures. Answers what was saved, also when the window was closed halfway. */
export async function convertWithUtility(
  ctx: AppletCtx,
  files: Files,
  folder: string,
  applet: string,
  pictures: readonly Picture[],
  thumbOf: (path: string) => string | undefined,
): Promise<Converted> {
  const { blobToBase64 } = await import("../vendor/@rightplace/image-converter/index.js");
  // Short ids: a path does not leave this Applet, and `input` holds 64 KiB.
  const byId = new Map(pictures.map((picture, at) => [String(at + 1), picture]));
  const pictureOf = (id: string) => {
    const picture = byId.get(id);
    if (!picture) throw new Error("No such picture");
    return picture;
  };
  const made: string[] = [];
  const done = await ctx.sdk.utility!.open({
    type: IMAGE_CONVERTER_TYPE,
    applet,
    input: {
      items: [...byId].map(([id, { name, size }]) => ({ id, name, ...(typeof size === "number" ? { size } : {}) })),
      itemType: "file",
      thumbs: true,
    },
    read: async (id) => {
      if (id.startsWith("thumb:")) {
        const small = thumbOf(pictureOf(id.slice("thumb:".length)).path);
        if (!small) throw new Error("No small picture");
        return (await fetch(small)).blob();
      }
      return asBlob(await readOriginal(ctx, files, folder, pictureOf(id).path));
    },
    write: async ({ name, blob, from }) => {
      if (from === undefined) throw new Error("Say which picture this was made from");
      const saved = await saveNew(files, folder, pathDirname(pictureOf(from).path), name, await blobToBase64(blob));
      made.push(saved);
      return { name: saved };
    },
  });
  return { made, failed: (done?.output as Answer | null | undefined)?.failed ?? [] };
}
