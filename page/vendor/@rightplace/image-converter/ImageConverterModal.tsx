// Image converter window: one image [controls | preview], or several [file list | controls |
// preview] with a pinned "All files" entry whose settings can be applied to every file. The
// preview is the REAL conversion (same code as the final convert) encoded in memory.
//
// It knows no Applet: where an original comes from (`load`), its small picture (`renderThumb`),
// what stands left in the footer (`footerStart`) and what becomes of the result (`onConvert`)
// are the Applet's. The class names are those of its first home, the WordPress media page.

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  Modal,
  Button,
  Input,
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
  SegmentedToggle,
  LoadingSpinner,
} from "@rightplace/ui";
import {
  RotateCcw,
  RotateCw,
  FlipHorizontal2,
  FlipVertical2,
  Undo2,
  Layers,
  AlertTriangle,
  Check,
} from "lucide-react";
import {
  type ConvertSettings,
  DEFAULT_CONVERT_SETTINGS,
  FORMAT_EXT,
  canMakeFormat,
  cannotMakeFormatText,
  convertImage,
  formatBytes,
  openImage,
  type ImageSource,
  type OpenedImage,
} from "./convert";

// ── Public contract ─────────────────────────────────────────────────

export interface ConverterItem {
  id: string;
  name: string;
  size?: number;
}

export interface ConvertJob {
  id: string;
  name: string;
  settings: ConvertSettings;
  /** Single-mode rename (base name, no extension). */
  filename?: string;
}

export interface ImageConverterModalProps<Item extends ConverterItem = ConverterItem> {
  open: boolean;
  onClose: () => void;
  items: Item[];
  /** An item's ORIGINAL, asked for when its preview is shown. Keep it stable (`useCallback`). */
  load: (item: Item) => Promise<ImageSource>;
  /** The window closes after it, unless it answers `false`. */
  onConvert: (jobs: ConvertJob[]) => void | false;
  /** Small picture of an item in the list of several. */
  renderThumb?: (item: Item, className: string) => ReactNode;
  /** Left side of the footer, for example where the result goes. */
  footerStart?: ReactNode;
  /** `data-rp-type` of an item, for example `acme.photo`. */
  itemType?: string;
  /** `data-rp-source`: the Resource the items belong to. */
  itemSource?: string;
}

// ── Internals ───────────────────────────────────────────────────────

const ALL = "__all__";

interface FileState {
  settings: ConvertSettings;
  custom: boolean;
  estBytes?: number;
  error?: string;
}

const CHECKER: React.CSSProperties = {
  backgroundImage:
    "linear-gradient(45deg, rgba(127,127,127,0.12) 25%, transparent 25%), linear-gradient(-45deg, rgba(127,127,127,0.12) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, rgba(127,127,127,0.12) 75%), linear-gradient(-45deg, transparent 75%, rgba(127,127,127,0.12) 75%)",
  backgroundSize: "16px 16px",
  backgroundPosition: "0 0, 0 8px, 8px -8px, -8px 0",
};

const SLIDER_CLS =
  "flex-1 h-1 appearance-none rounded-full bg-foreground/[0.08] accent-foreground/40 cursor-pointer [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-2.5 [&::-webkit-slider-thumb]:h-2.5 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-foreground/50";

function cloneSettings(s: ConvertSettings): ConvertSettings {
  return { ...s, resize: { ...s.resize } };
}

function baseName(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(0, dot) : name;
}

function extOf(name: string): string {
  return name.split(".").pop()?.toLowerCase() ?? "";
}

// ── Small controls ──────────────────────────────────────────────────

function SliderRow({
  label,
  value,
  min,
  max,
  onChange,
  suffix = "",
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
  suffix?: string;
}) {
  return (
    <div className="comp-media-converter__slider-row flex items-center gap-2">
      <span className="comp-media-converter__slider-label w-20 shrink-0 text-muted-foreground">
        {label}
      </span>
      <input
        type="range"
        min={min}
        max={max}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className={SLIDER_CLS}
      />
      <span className="comp-media-converter__slider-value w-9 shrink-0 text-right tabular-nums text-muted-foreground">
        {value}
        {suffix}
      </span>
    </div>
  );
}

function ToggleRow({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <button
      className="comp-media-converter__toggle-row flex w-full items-center gap-2 rounded px-1 py-0.5 text-left hover:bg-foreground/5"
      onClick={() => onChange(!checked)}
    >
      <span className="comp-media-converter__toggle-box flex size-4 shrink-0 items-center justify-center rounded border border-border/60">
        {checked && <Check className="size-3" />}
      </span>
      <span className="comp-media-converter__toggle-label">{label}</span>
    </button>
  );
}

function IconBtn({
  title,
  onClick,
  active,
  children,
}: {
  title: string;
  onClick: () => void;
  active?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      title={title}
      onClick={onClick}
      className={`comp-media-converter__icon-btn flex size-7 items-center justify-center rounded-md border ${
        active
          ? "border-primary/50 bg-primary/15 text-foreground"
          : "border-border/60 hover:bg-foreground/[0.06] text-muted-foreground"
      }`}
    >
      {children}
    </button>
  );
}

// ── Controls panel (shared by master + per-file) ────────────────────

function ControlsPanel({
  value,
  onChange,
  isMaster,
  fileCount,
  onApplyAll,
  filename,
  onFilenameChange,
  sourceExt,
  defaults,
  webpAvailable,
}: {
  value: ConvertSettings;
  onChange: (next: ConvertSettings) => void;
  isMaster: boolean;
  fileCount: number;
  onApplyAll?: () => void;
  /** Single-mode rename; undefined hides the field. */
  filename?: string;
  onFilenameChange?: (v: string) => void;
  sourceExt?: string;
  /** What Reset goes back to. */
  defaults: ConvertSettings;
  webpAvailable: boolean;
}) {
  const set = useCallback(
    (patch: Partial<ConvertSettings>) => onChange({ ...cloneSettings(value), ...patch }),
    [value, onChange],
  );

  const showQuality = value.format !== "png";
  const isGif = sourceExt === "gif";

  return (
    <div className="comp-media-converter__controls flex h-full min-h-0 flex-col">
      <div className="comp-media-converter__controls-scroll flex-1 space-y-3 overflow-y-auto px-3 py-3">
        <div className="comp-media-converter__field flex flex-col gap-1">
          <span className="text-muted-foreground">Format</span>
          <Select
            value={value.format}
            onValueChange={(v) => set({ format: v as ConvertSettings["format"] })}
          >
            <SelectTrigger className="comp-media-converter__format-trigger">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="webp" disabled={!webpAvailable}>WebP</SelectItem>
              <SelectItem value="jpeg">JPEG (.jpg)</SelectItem>
              <SelectItem value="png">PNG</SelectItem>
            </SelectContent>
          </Select>
          {!webpAvailable && (
            <span className="comp-media-converter__format-note text-muted-foreground">
              {cannotMakeFormatText("webp")}
            </span>
          )}
        </div>

        {showQuality && (
          <div className="comp-media-converter__field flex flex-col gap-1">
            <SliderRow
              label="Quality"
              value={value.quality}
              min={1}
              max={100}
              onChange={(quality) => set({ quality })}
            />
            {value.format === "webp" && value.quality === 100 && (
              <span className="text-muted-foreground opacity-70">
                WebP at 100 is still lossy — use PNG for lossless.
              </span>
            )}
          </div>
        )}

        <div className="comp-media-converter__field flex flex-col gap-1.5">
          <span className="text-muted-foreground">Resize</span>
          <Select
            value={value.resize.mode}
            onValueChange={(mode) =>
              set({
                resize:
                  mode === "percent"
                    ? { mode: "percent", percent: 50 }
                    : mode === "fit"
                      ? { mode: "fit", width: 1920, height: 1080 }
                      : { mode: "none" },
              })
            }
          >
            <SelectTrigger className="comp-media-converter__resize-trigger">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">Original size</SelectItem>
              <SelectItem value="percent">Scale by percent</SelectItem>
              <SelectItem value="fit">Fit within box</SelectItem>
            </SelectContent>
          </Select>
          {value.resize.mode === "percent" && (
            <SliderRow
              label="Scale"
              value={value.resize.percent}
              min={10}
              max={100}
              suffix="%"
              onChange={(percent) => set({ resize: { mode: "percent", percent } })}
            />
          )}
          {value.resize.mode === "fit" && (
            <div className="flex items-center gap-2">
              <Input
                type="number"
                value={value.resize.width}
                onChange={(e) =>
                  set({
                    resize: {
                      mode: "fit",
                      width: Number(e.target.value) || 1,
                      height: (value.resize as { height: number }).height,
                    },
                  })
                }
                className="comp-media-converter__fit-w"
              />
              <span className="text-muted-foreground">×</span>
              <Input
                type="number"
                value={value.resize.height}
                onChange={(e) =>
                  set({
                    resize: {
                      mode: "fit",
                      width: (value.resize as { width: number }).width,
                      height: Number(e.target.value) || 1,
                    },
                  })
                }
                className="comp-media-converter__fit-h"
              />
            </div>
          )}
          {value.resize.mode !== "none" && (
            <span className="text-muted-foreground opacity-70">
              Aspect ratio preserved. Never upscales.
            </span>
          )}
        </div>

        <div className="comp-media-converter__field flex flex-col gap-1">
          <span className="text-muted-foreground">Rotate & flip</span>
          <div className="flex items-center gap-1.5">
            <IconBtn
              title="Rotate left"
              onClick={() => set({ rotate: ((value.rotate + 270) % 360) as ConvertSettings["rotate"] })}
            >
              <RotateCcw className="size-4" />
            </IconBtn>
            <IconBtn
              title="Rotate right"
              onClick={() => set({ rotate: ((value.rotate + 90) % 360) as ConvertSettings["rotate"] })}
            >
              <RotateCw className="size-4" />
            </IconBtn>
            <IconBtn
              title="Flip horizontal"
              active={value.flipH}
              onClick={() => set({ flipH: !value.flipH })}
            >
              <FlipHorizontal2 className="size-4" />
            </IconBtn>
            <IconBtn
              title="Flip vertical"
              active={value.flipV}
              onClick={() => set({ flipV: !value.flipV })}
            >
              <FlipVertical2 className="size-4" />
            </IconBtn>
            {value.rotate !== 0 && (
              <span className="ml-1 text-muted-foreground tabular-nums">{value.rotate}°</span>
            )}
          </div>
        </div>

        <div className="comp-media-converter__field flex flex-col gap-1">
          <span className="text-muted-foreground">Adjustments</span>
          <ToggleRow
            label="Grayscale"
            checked={value.grayscale}
            onChange={(grayscale) => set({ grayscale })}
          />
          <ToggleRow label="Sepia" checked={value.sepia} onChange={(sepia) => set({ sepia })} />
          <ToggleRow label="Invert" checked={value.invert} onChange={(invert) => set({ invert })} />
          <SliderRow
            label="Brightness"
            value={value.brightness}
            min={50}
            max={150}
            onChange={(brightness) => set({ brightness })}
          />
          <SliderRow
            label="Contrast"
            value={value.contrast}
            min={50}
            max={150}
            onChange={(contrast) => set({ contrast })}
          />
          <SliderRow
            label="Saturation"
            value={value.saturation}
            min={50}
            max={150}
            onChange={(saturation) => set({ saturation })}
          />
        </div>

        {filename !== undefined && onFilenameChange && (
          <div className="comp-media-converter__field flex flex-col gap-1">
            <span className="text-muted-foreground">File name</span>
            <div className="flex items-center gap-1.5">
              <Input
                value={filename}
                onChange={(e) => onFilenameChange(e.target.value)}
                placeholder="file-name"
              />
              <span className="text-muted-foreground shrink-0">.{FORMAT_EXT[value.format]}</span>
            </div>
          </div>
        )}

        {isGif && (
          <div className="comp-media-converter__hint flex items-start gap-1.5 rounded-md border border-border/60 bg-foreground/[0.03] px-2 py-1.5 text-muted-foreground">
            <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
            <span>Animated GIFs are flattened to their first frame.</span>
          </div>
        )}
      </div>

      <div
        className="comp-media-converter__controls-footer flex shrink-0 items-center gap-2 border-t border-border/40 px-3"
        style={{ height: "var(--toolbar-height)" }}
      >
        <Button
          variant="outline"
          size="sm"
          onClick={() => onChange(cloneSettings(defaults))}
          className="comp-media-converter__reset"
        >
          <Undo2 className="mr-1 size-3.5" />
          Reset
        </Button>
        {isMaster && onApplyAll && (
          <Button size="sm" onClick={onApplyAll} className="comp-media-converter__apply-all flex-1">
            <Layers className="mr-1 size-3.5" />
            Apply to all {fileCount}
          </Button>
        )}
      </div>
    </div>
  );
}

// ── Modal ───────────────────────────────────────────────────────────

export function ImageConverterModal<Item extends ConverterItem>({
  open,
  onClose,
  items: nodes,
  load,
  onConvert,
  renderThumb,
  footerStart,
  itemType = "file",
  itemSource,
}: ImageConverterModalProps<Item>) {
  const multi = nodes.length > 1;

  // Assumed until the web view was asked, a moment after the first mount.
  const [webpAvailable, setWebpAvailable] = useState(true);
  useEffect(() => {
    let cancelled = false;
    void canMakeFormat("webp").then((ok) => {
      if (!cancelled) setWebpAvailable(ok);
    });
    return () => {
      cancelled = true;
    };
  }, []);
  // PNG where WebP cannot be made: it keeps transparency, JPEG would not.
  const defaults = useMemo<ConvertSettings>(
    () => (webpAvailable ? DEFAULT_CONVERT_SETTINGS : { ...DEFAULT_CONVERT_SETTINGS, format: "png" }),
    [webpAvailable],
  );

  const [selectedId, setSelectedId] = useState<string>(ALL);
  const [master, setMaster] = useState<ConvertSettings>(cloneSettings(DEFAULT_CONVERT_SETTINGS));
  const [files, setFiles] = useState<Map<string, FileState>>(new Map());
  const [filename, setFilename] = useState("");
  const [showOriginal, setShowOriginal] = useState(false);

  // Staged originals cache — survives selection changes within one session.
  const stagedRef = useRef<Map<string, OpenedImage>>(new Map());
  const [stagedVersion, setStagedVersion] = useState(0);
  const [staging, setStaging] = useState(false);
  const [stageError, setStageError] = useState<string | null>(null);

  // Preview output.
  const [preview, setPreview] = useState<{
    forId: string;
    url: string;
    width: number;
    height: number;
    bytes: number;
  } | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const previewTokenRef = useRef(0);

  // Reset per open.
  useEffect(() => {
    if (!open) return;
    setSelectedId(multi ? ALL : nodes[0]?.id ?? ALL);
    setMaster(cloneSettings(defaults));
    setFiles(
      new Map(
        nodes.map((n) => [n.id, { settings: cloneSettings(defaults), custom: false }]),
      ),
    );
    setFilename(nodes.length === 1 ? baseName(nodes[0].name) : "");
    setShowOriginal(false);
    setPreview(null);
    setStageError(null);
    for (const entry of stagedRef.current.values()) entry.dispose();
    stagedRef.current = new Map();
    setStagedVersion((v) => v + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, defaults]);

  // Revoke preview object URLs.
  useEffect(() => () => {
    if (preview?.url) URL.revokeObjectURL(preview.url);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => () => {
    for (const entry of stagedRef.current.values()) entry.dispose();
  }, []);

  // The node whose pixels the preview shows: selected file, or first file for "All".
  const previewNode = useMemo(() => {
    if (selectedId !== ALL) return nodes.find((n) => n.id === selectedId) ?? nodes[0];
    return nodes[0];
  }, [selectedId, nodes]);

  // Effective settings driving the preview.
  const previewSettings = useMemo(() => {
    if (selectedId === ALL) return master;
    return files.get(selectedId)?.settings ?? master;
  }, [selectedId, master, files]);

  // ── Lazy staging: download + decode the preview target's original ──
  useEffect(() => {
    if (!open || !previewNode) return;
    if (stagedRef.current.has(previewNode.id)) return;
    const node = previewNode;
    let cancelled = false;
    setStaging(true);
    setStageError(null);
    (async () => {
      const opened = await openImage(await load(node), node.name);
      if (cancelled) {
        opened.dispose();
        return;
      }
      stagedRef.current.set(node.id, opened);
      setStagedVersion((v) => v + 1);
    })()
      .catch((err) => {
        if (!cancelled) {
          console.error("[media-converter] stage failed:", err);
          setStageError(String(err));
          setFiles((prev) => {
            const next = new Map(prev);
            const f = next.get(previewNode.id);
            if (f) next.set(previewNode.id, { ...f, error: String(err) });
            return next;
          });
        }
      })
      .finally(() => {
        if (!cancelled) setStaging(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, previewNode, load]);

  // ── Debounced real-conversion preview ───────────────────────────────
  useEffect(() => {
    if (!open || !previewNode) return;
    const staged = stagedRef.current.get(previewNode.id);
    if (!staged) return;
    const token = ++previewTokenRef.current;
    setPreviewing(true);
    const timer = setTimeout(async () => {
      try {
        const result = await convertImage(staged.img, previewSettings);
        if (previewTokenRef.current !== token) return; // superseded
        const url = URL.createObjectURL(result.blob);
        setPreview((prev) => {
          if (prev?.url) URL.revokeObjectURL(prev.url);
          return {
            forId: previewNode.id,
            url,
            width: result.width,
            height: result.height,
            bytes: result.blob.size,
          };
        });
        setFiles((prev) => {
          const next = new Map(prev);
          const f = next.get(previewNode.id);
          if (f) next.set(previewNode.id, { ...f, estBytes: result.blob.size });
          return next;
        });
      } catch (err) {
        console.error("[media-converter] preview failed:", err);
      } finally {
        if (previewTokenRef.current === token) setPreviewing(false);
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [open, previewNode, previewSettings, stagedVersion]);

  // ── Handlers ────────────────────────────────────────────────────────
  const handleControlsChange = useCallback(
    (next: ConvertSettings) => {
      if (selectedId === ALL) {
        setMaster(next);
      } else {
        setFiles((prev) => {
          const map = new Map(prev);
          const f = map.get(selectedId);
          if (f) map.set(selectedId, { ...f, settings: next, custom: true });
          return map;
        });
      }
    },
    [selectedId],
  );

  const handleApplyAll = useCallback(() => {
    setFiles((prev) => {
      const map = new Map(prev);
      for (const [id, f] of map) {
        map.set(id, { ...f, settings: cloneSettings(master), custom: false });
      }
      return map;
    });
  }, [master]);

  const handleConvert = useCallback(() => {
    const jobs: ConvertJob[] = nodes
      .filter((n) => !files.get(n.id)?.error)
      .map((n) => ({
        id: n.id,
        name: n.name,
        settings: cloneSettings(files.get(n.id)?.settings ?? master),
        ...(nodes.length === 1 && filename.trim() ? { filename: filename.trim() } : {}),
      }));
    if (jobs.length === 0 || onConvert(jobs) === false) return;
    onClose();
  }, [nodes, files, master, filename, onConvert, onClose]);

  // ── Renders ─────────────────────────────────────────────────────────
  const staged = previewNode ? stagedRef.current.get(previewNode.id) : undefined;
  const origBytes = staged?.bytes ?? previewNode?.size ?? 0;
  const previewCurrent = preview && previewNode && preview.forId === previewNode.id;
  const convertibleCount = nodes.filter((n) => !files.get(n.id)?.error).length;

  return (
    <Modal open={open} onClose={onClose} maxWidth={1180} className="comp-media-converter">
      <Modal.Header>
        {multi ? `Convert ${nodes.length} Images` : "Convert Image"}
      </Modal.Header>

      <Modal.Body className="comp-media-converter__body !p-0">
        {/* Side by side, or in a narrow pane the preview pinned on top and the rest scrolling below it. */}
        <div className="@container">
        <div className="flex h-[70vh] min-h-[420px] @max-[720px]:flex-col @max-[720px]:overflow-y-auto">
          {/* ── Column 1 (bulk only): file list ── */}
          {multi && (
            <div className="comp-media-converter__file-list flex shrink-0 flex-col border-border/40 @min-[720px]:w-60 @min-[720px]:border-r @max-[720px]:max-h-44 @max-[720px]:border-b">
              <button
                onClick={() => setSelectedId(ALL)}
                className={`comp-media-converter__all-files flex items-center gap-2 border-b border-border/40 px-3 text-left ${
                  selectedId === ALL ? "bg-primary/10" : "hover:bg-foreground/[0.04]"
                }`}
                style={{ height: "var(--toolbar-height)" }}
              >
                <Layers className="size-4 shrink-0 text-primary" />
                <span className="font-medium">All files</span>
                <span className="ml-auto text-muted-foreground tabular-nums">{nodes.length}</span>
              </button>
              <div className="comp-media-converter__file-scroll flex-1 overflow-y-auto py-1">
                {nodes.map((n) => {
                  const f = files.get(n.id);
                  const active = selectedId === n.id;
                  return (
                    <button
                      key={n.id}
                      onClick={() => setSelectedId(n.id)}
                      className={`comp-media-converter__file-row flex w-full items-center gap-2 px-2 py-1.5 text-left ${
                        active ? "bg-primary/10" : "hover:bg-foreground/[0.04]"
                      }`}
                      data-rp-id={n.id}
                      data-rp-type={itemType}
                      data-rp-label={n.name}
                      data-rp-source={itemSource}
                    >
                      <span className="comp-media-converter__file-thumb flex size-8 shrink-0 items-center justify-center overflow-hidden rounded bg-foreground/[0.05]">
                        {renderThumb?.(n, "size-8 object-cover")}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate">{n.name}</span>
                        <span className="block truncate text-muted-foreground">
                          {f?.error ? (
                            <span className="text-destructive">failed to load</span>
                          ) : (
                            <>
                              {n.size ? formatBytes(n.size) : "—"}
                              {f?.estBytes != null && <> → {formatBytes(f.estBytes)}</>}
                            </>
                          )}
                        </span>
                      </span>
                      {f?.custom && (
                        <span
                          title="Custom settings"
                          className="comp-media-converter__custom-dot size-1.5 shrink-0 rounded-full bg-primary"
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* ── Column 2: controls ── */}
          <div className="comp-media-converter__controls-col shrink-0 border-border/40 @min-[720px]:w-[300px] @min-[720px]:border-r">
            <ControlsPanel
              value={previewSettings}
              onChange={handleControlsChange}
              isMaster={multi && selectedId === ALL}
              fileCount={nodes.length}
              onApplyAll={handleApplyAll}
              filename={nodes.length === 1 ? filename : undefined}
              onFilenameChange={nodes.length === 1 ? setFilename : undefined}
              sourceExt={previewNode ? extOf(previewNode.name) : undefined}
              defaults={defaults}
              webpAvailable={webpAvailable}
            />
          </div>

          {/* ── Column 3: preview ── */}
          <div className="comp-media-converter__preview-col flex min-w-0 flex-col border-border/40 @min-[720px]:flex-1 @max-[720px]:sticky @max-[720px]:top-0 @max-[720px]:z-10 @max-[720px]:bg-card @max-[720px]:order-first @max-[720px]:h-[45%] @max-[720px]:min-h-[220px] @max-[720px]:shrink-0 @max-[720px]:border-b">
            <div
              className="comp-media-converter__preview-toolbar flex shrink-0 items-center gap-2 border-b border-border/40 px-3"
              style={{ height: "var(--toolbar-height)" }}
            >
              <SegmentedToggle<"converted" | "original">
                value={showOriginal ? "original" : "converted"}
                onChange={(v) => setShowOriginal(v === "original")}
                options={[
                  { value: "converted", label: "Converted" },
                  { value: "original", label: "Original" },
                ]}
                size="sm"
                className="comp-media-converter__preview-toggle"
              />
              {previewNode && (
                <span className="min-w-0 flex-1 truncate text-right text-muted-foreground">
                  {previewNode.name}
                </span>
              )}
            </div>

            <div
              className="comp-media-converter__preview-stage relative flex min-h-0 flex-1 items-center justify-center overflow-hidden p-4"
              style={CHECKER}
            >
              {stageError ? (
                <div className="comp-media-converter__preview-error flex flex-col items-center gap-2 text-muted-foreground">
                  <AlertTriangle className="size-6 text-destructive" />
                  <span>Couldn't load this image</span>
                </div>
              ) : staging && !staged ? (
                <LoadingSpinner label="Preparing image…" />
              ) : showOriginal && staged ? (
                <img
                  src={staged.src}
                  alt="Original"
                  className="comp-media-converter__preview-img max-h-full max-w-full object-contain"
                />
              ) : previewCurrent ? (
                <img
                  src={preview!.url}
                  alt="Converted preview"
                  className="comp-media-converter__preview-img max-h-full max-w-full object-contain"
                />
              ) : (
                <LoadingSpinner label="Converting preview…" />
              )}
              {previewing && previewCurrent && !showOriginal && (
                <span className="comp-media-converter__preview-refreshing absolute right-2 top-2 rounded-full bg-background/80 px-2 py-0.5 text-muted-foreground">
                  updating…
                </span>
              )}
            </div>

            <div
              className="comp-media-converter__preview-readout flex shrink-0 items-center gap-3 border-t border-border/40 px-3 text-muted-foreground"
              style={{ height: "var(--toolbar-height)" }}
            >
              {staged && (
                <span className="tabular-nums">
                  {staged.img.naturalWidth}×{staged.img.naturalHeight}
                  {previewCurrent &&
                    (preview!.width !== staged.img.naturalWidth ||
                      preview!.height !== staged.img.naturalHeight) && (
                      <>
                        {" → "}
                        {preview!.width}×{preview!.height}
                      </>
                    )}
                </span>
              )}
              {origBytes > 0 && previewCurrent && (
                <span className="tabular-nums">
                  {formatBytes(origBytes)} → {formatBytes(preview!.bytes)}{" "}
                  <span
                    className={
                      preview!.bytes <= origBytes ? "text-primary" : "text-destructive"
                    }
                  >
                    ({preview!.bytes <= origBytes ? "−" : "+"}
                    {Math.abs(Math.round((1 - preview!.bytes / origBytes) * 100))}%)
                  </span>
                </span>
              )}
              {previewSettings.format === "jpeg" && (
                <span className="ml-auto truncate opacity-70">
                  Transparency flattens to white in JPEG
                </span>
              )}
            </div>
          </div>
        </div>
        </div>
      </Modal.Body>

      <Modal.Footer className="comp-media-converter__footer items-center gap-2 border-t border-border/40 pt-3">
        {footerStart ?? <div className="flex-1" />}
        <Button variant="outline" size="sm" onClick={onClose} className="comp-media-converter__cancel">
          Cancel
        </Button>
        <Button
          size="sm"
          onClick={handleConvert}
          disabled={convertibleCount === 0}
          className="comp-media-converter__submit"
        >
          {multi ? `Convert ${convertibleCount} Images` : "Convert"}
        </Button>
      </Modal.Footer>
    </Modal>
  );
}
