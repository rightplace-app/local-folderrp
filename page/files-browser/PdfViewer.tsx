// A PDF of the folder, shown in place of the files (the frame reads it from the folder's file address).

import { useEffect, useState } from "react";
import type { AppletCtx } from "@rightplace/applet-sdk/v2";
import { ArrowLeft, ExternalLink } from "lucide-react";
import { Button } from "@rightplace/ui";

/** `path` below `folder` as a URL path, or null when it is not inside it. */
export function urlPathBelow(folder: string, path: string): string | null {
  const base = folder.replace(/\\/g, "/").replace(/\/+$/, "");
  const full = path.replace(/\\/g, "/");
  if (!full.startsWith(`${base}/`)) return null;
  return full.slice(base.length + 1).split("/").map(encodeURIComponent).join("/");
}

export default function PdfViewer({ ctx, folder, path, name, onOpenExternal, onClose }: {
  ctx: AppletCtx;
  folder: string;
  path: string;
  name: string;
  onOpenExternal: () => void;
  onClose: () => void;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    const below = urlPathBelow(folder, path);
    void Promise.resolve(below === null ? null : ctx.sdk.fileUrls?.base())
      .then((base) => {
        if (!live) return;
        if (base) setUrl(`${base.baseUrl.replace(/\/$/, "")}/${below}`);
        else setFailed(true);
      })
      .catch(() => live && setFailed(true));
    return () => { live = false; };
  }, [ctx, folder, path]);

  return (
    <div className="comp-local-folder-pdf absolute inset-0 z-40 flex flex-col bg-background">
      <div className="comp-local-folder-pdf__toolbar flex shrink-0 items-center gap-2 border-b border-border px-3" style={{ height: "var(--toolbar-height)" }}>
        <Button variant="ghost" size="icon" className="comp-local-folder-pdf__back size-7 shrink-0" onClick={onClose} title="Back to files">
          <ArrowLeft size={15} />
        </Button>
        <span className="comp-local-folder-pdf__name min-w-0 flex-1 truncate opacity-70">{name}</span>
        <Button variant="ghost" size="sm" className="comp-local-folder-pdf__external shrink-0 gap-1" onClick={onOpenExternal}>
          <ExternalLink size={14} />
          Open External
        </Button>
      </div>
      {failed && <p role="alert" className="comp-local-folder-pdf__failed p-4 opacity-70">This PDF cannot be shown here. Open it externally.</p>}
      {url && <iframe className="comp-local-folder-pdf__frame w-full flex-1 border-0" src={url} title={name} />}
    </div>
  );
}
