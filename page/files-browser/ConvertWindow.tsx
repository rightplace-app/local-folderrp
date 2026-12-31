// The shared image converter over the files; loaded when "Convert" is chosen.

import { useCallback } from "react";
import type { AppletCtx } from "@rightplace/applet-sdk/v2";
import { ImageConverterModal, type ConverterItem, type ConvertJob } from "../vendor/@rightplace/image-converter/index.js";
import type { LocalFolderDataSource } from "../adapter/index.js";
import { readOriginal } from "./convert-images.js";

export default function ConvertWindow({ ctx, adapter, folder, items, thumbOf, onConvert, onClose }: {
  ctx: AppletCtx;
  adapter: LocalFolderDataSource;
  folder: string;
  /** The images, named by their whole paths. */
  items: ConverterItem[];
  /** A small picture the page has already. */
  thumbOf: (path: string) => string | undefined;
  onConvert: (jobs: ConvertJob[]) => void;
  onClose: () => void;
}) {
  const load = useCallback((item: ConverterItem) => readOriginal(ctx, adapter, folder, item.id), [adapter, ctx, folder]);
  return (
    <ImageConverterModal
      open
      onClose={onClose}
      items={items}
      load={load}
      onConvert={onConvert}
      renderThumb={(item, className) => {
        const src = thumbOf(item.id);
        return src ? <img src={src} alt="" className={className} /> : null;
      }}
      itemType="file"
    />
  );
}
