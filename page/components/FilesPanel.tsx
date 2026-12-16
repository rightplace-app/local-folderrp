import { useEffect, useState } from "react";
import type { AppletCtx } from "@rightplace/applet-sdk/v2";
import { Copy, ExternalLink, FileCode, FileText, FolderOpen } from "lucide-react";
import type { SelectedFileInfo } from "../host-stubs/index.js";
import type { LocalFolderDataSource } from "../adapter/index.js";
import { buildCodeAppletTabPath, findCodeEditorTarget } from "../files-browser/code-editor-target.js";

const IMAGE_EXTS = new Set(["png", "jpg", "jpeg", "gif", "webp", "bmp", "avif", "svg"]);
const VIDEO_EXTS = new Set(["mp4", "mov", "webm"]);
const CODE_TEXT_EXTS = new Set([
  "js", "jsx", "ts", "tsx", "json", "html", "css", "scss", "md",
  "yaml", "yml", "xml", "sql", "py", "rs", "go", "toml", "sh", "bash",
  "php", "rb", "java", "c", "cpp", "h", "hpp", "swift", "kt", "lua",
  "r", "svg", "txt", "log", "env", "gitignore", "dockerignore",
  "makefile", "cmake", "gradle", "ini", "cfg", "conf", "csv", "tsv",
]);

function formatSize(bytes?: number): string {
  if (bytes == null) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDate(ms?: number): string {
  if (!ms) return "—";
  const d = new Date(ms);
  const now = new Date();
  const sameYear = d.getFullYear() === now.getFullYear();
  const month = d.toLocaleString("en-US", { month: "short" });
  const day = d.getDate();
  const time = d.toLocaleString("en-US", { hour: "numeric", minute: "2-digit", hour12: true });
  if (sameYear) return `${month} ${day}, ${time}`;
  return `${month} ${day}, ${d.getFullYear()}`;
}

/** The Files side panel: this page mounted with tabPath "panel/files-widget"; the page posts the
 *  selected file on the `selection` topic (ctx.views). */
export default function FilesPanel({ ctx, adapter }: { ctx: AppletCtx; adapter: LocalFolderDataSource }) {
  const [info, setInfo] = useState<SelectedFileInfo | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | undefined>(undefined);
  useEffect(() => ctx.views?.on("selection", (data) => setInfo((data as SelectedFileInfo | null) ?? null)), [ctx]);
  useEffect(() => {
    setPreviewUrl(undefined);
    if (!info || info.type !== "file" || !IMAGE_EXTS.has(info.ext)) return;
    let url: string | undefined;
    let live = true;
    const base = info.id.substring(0, info.id.lastIndexOf("/"));
    adapter.readFileBase64({ path: info.id, basePath: base }).then((b64) => {
      if (!live) return;
      const bytes = Uint8Array.from(atob(String(b64)), (c) => c.charCodeAt(0));
      url = URL.createObjectURL(new Blob([bytes], { type: info.ext === "svg" ? "image/svg+xml" : `image/${info.ext === "jpg" ? "jpeg" : info.ext}` }));
      setPreviewUrl(url);
    }).catch(() => {});
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [adapter, info]);

  if (!info) {
    return (
      <div className="h-full flex flex-col items-center justify-center px-4 text-center">
        <FileText size={32} className="opacity-70 mb-2" />
        <p className="opacity-70">Select a file to see details</p>
      </div>
    );
  }

  const isImage = IMAGE_EXTS.has(info.ext);
  const isVideo = false;
  const hasPreview = isImage && previewUrl;
  const parentPath = info.id.substring(0, info.id.lastIndexOf("/"));
  const isCode = CODE_TEXT_EXTS.has(info.ext);

  const handleCopyPath = () => {
    void ctx.sdk.clipboard?.write(info.id);
  };

  const handleOpenInCodeEditor = async () => {
    const fallback = () => { ctx.sdk.localFiles?.openPath(info.id).catch(() => {}); };
    try {
      const target = await findCodeEditorTarget(ctx, info.id);
      if (target && typeof ctx.sdk.workspaces?.openResource === "function") {
        await ctx.sdk.workspaces.openResource({
          resourceId: target.resourceId,
          appletId: "@rightplace/code",
          tabPath: buildCodeAppletTabPath(target.resourceId, target.relativeFile, crypto.randomUUID()),
        });
        return;
      }
    } catch {
      /* fall back to the default app */
    }
    fallback();
  };

  return (
    <div className="h-full flex flex-col overflow-y-auto">
      {/* Preview */}
      {hasPreview && (
        <div className="shrink-0 px-3 pt-3 pb-2">
          <div className="rounded-md overflow-hidden border border-border/30 bg-foreground/[0.03]">
            {isImage && (
              <img
                src={previewUrl}
                alt={info.name}
                className="w-full h-auto max-h-40 object-contain"
              />
            )}
            {isVideo && (
              <video
                src={previewUrl}
                className="w-full h-auto max-h-40 object-contain"
                muted
                playsInline
              />
            )}
          </div>
        </div>
      )}

      {/* Filename */}
      <div className="px-3 pt-2 pb-1">
        <p className="font-medium tracking-tight truncate">{info.name}</p>
      </div>

      {/* Path with copy button */}
      <div className="px-3 pb-2 flex items-center gap-1 min-w-0">
        <p className="text-xs opacity-70 truncate flex-1">{parentPath}</p>
        <button
          onClick={handleCopyPath}
          title="Copy full path"
          className="shrink-0 flex items-center justify-center w-5 h-5 rounded opacity-70 hover:opacity-80 hover:bg-foreground/5"
        >
          <Copy size={11} />
        </button>
      </div>

      {/* Info table */}
      <div className="px-3 py-2 border-t border-border/30">
        <table className="w-full">
          <tbody>
            <tr>
              <td className="py-0.5 pr-3 opacity-70">Type</td>
              <td className="py-0.5 text-right">{info.ext.toUpperCase() || "—"}</td>
            </tr>
            <tr>
              <td className="py-0.5 pr-3 opacity-70">Size</td>
              <td className="py-0.5 text-right">{formatSize(info.size)}</td>
            </tr>
            <tr>
              <td className="py-0.5 pr-3 opacity-70">Modified</td>
              <td className="py-0.5 text-right">{formatDate(info.modifiedAt)}</td>
            </tr>
          </tbody>
        </table>
      </div>

      {/* Actions */}
      <div className="px-3 py-2 border-t border-border/30 flex flex-col gap-1">
        {isCode && (
          <button
            onClick={() => { void handleOpenInCodeEditor(); }}
            className="flex items-center gap-2 px-2 py-1.5 rounded-md hover:bg-foreground/[0.06] w-full text-left"
          >
            <FileCode size={13} className="opacity-70" />
            Open in Code Editor
          </button>
        )}
        <button
          onClick={() => { ctx.sdk.localFiles?.openPath(info.id).catch(() => {}); }}
          className="flex items-center gap-2 px-2 py-1.5 rounded-md hover:bg-foreground/[0.06] w-full text-left"
        >
          <ExternalLink size={13} className="opacity-70" />
          Open in Default App
        </button>
        <button
          onClick={() => { ctx.sdk.localFiles?.reveal(info.id).catch(() => {}); }}
          className="flex items-center gap-2 px-2 py-1.5 rounded-md hover:bg-foreground/[0.06] w-full text-left"
        >
          <FolderOpen size={13} className="opacity-70" />
          Reveal in Finder
        </button>
      </div>
    </div>
  );
}
