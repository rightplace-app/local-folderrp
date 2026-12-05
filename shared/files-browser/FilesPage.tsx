// REWIRED: cp'd verbatim from apps/rightplace-core/src/pages/project/resource/ResourceFilesPage.tsx.
// Imports rewired through @shared/host-stubs + adapter; `invoke()` swapped for adapter calls.
// Page now takes `{ ctx, adapter }` props.
import { useState, useMemo, useCallback, useEffect, useRef } from "react";
import { useAtomValue, getDefaultStore } from "jotai";
import type { AppletCtx } from "@rightplace/applet-sdk/v2";
import { useAsyncTree, FileNavigator, FileTable, findNodeById } from "@rightplace/file-navigator";
import type { FileNode, FileTableViewMode, FileTableFooterInfo } from "@rightplace/file-navigator";
import {
  createBundleFtpFsSource,
  ftpReadFile,
  ftpCreateFile,
  ftpCreateDir,
  ftpDeleteFile,
  ftpDeleteDir,
  ftpRename,
  getFtpTreeCache,
  setFtpTreeCache,
} from "./lib/bundle-ftp-source.js";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { Loader2, AlertCircle, RefreshCw, FolderOpen, FileCode, Copy, Eye, X, FilePlus, FolderPlus, Pencil, Trash2, Scissors, ClipboardPaste, ExternalLink } from "lucide-react";
import { Button, ContextMenu, useConfirm, useToast } from "@rightplace/ui";
import type { ContextMenuState, ContextMenuItem } from "@rightplace/ui";
import {
  useTabParams,
  useViewState,
  useCommonPaneMenu,
  usePaneActions,
  usePaneId,
  useIsTabActive,
  PaneFooterPortal,
  useResource,
  useDropZone,
  useNavigatorClipboard,
  navigatorClipboardAtom,
  dragSourcePaneAtom,
  activeTransfersAtom,
  folderReloadSignalAtom,
  focusedPaneIdAtom,
  transferKey,
  executeTransfer,
  remoteOpenFile,
  remoteCloseResource,
  pathBasename,
  openTab as openAppletTab,
  type TransferItem,
} from "@rightplace/applet-host-compat/host-stubs";
import type { FtpDataSource } from "../../applets/ftp/src/adapter/index.js";
import { invoke, convertFileSrc } from "@tauri-apps/api/core";
import { useFtpDragOut } from "./hooks/useFtpDragOut.js";
import { useDragHighlight } from "./hooks/useDragHighlight.js";

// ── File type detection ─────────────────────────────────────────────

const CODE_TEXT_EXTS = new Set([
  "js", "jsx", "ts", "tsx", "json", "html", "css", "scss", "md",
  "yaml", "yml", "xml", "sql", "py", "rs", "go", "toml", "sh", "bash",
  "php", "rb", "java", "c", "cpp", "h", "hpp", "swift", "kt", "lua",
  "r", "svg", "txt", "log", "env", "gitignore", "dockerignore",
  "makefile", "cmake", "gradle", "ini", "cfg", "conf", "csv", "tsv",
  "astro", "vue", "svelte",
]);

const IMAGE_EXTS = new Set([
  "png", "jpg", "jpeg", "gif", "webp", "bmp", "avif", "ico",
]);

function getExt(name: string) {
  return name.split(".").pop()?.toLowerCase() ?? "";
}

// ── View-state shape ─────────────────────────────────────────────────

interface FilesViewState {
  expandedFolders: string[];
  activeFolderId: string | null;
  navigatorWidth: number;
  navigatorCollapsed: boolean;
  viewMode: "table" | "grid";
  gridSize: number;
  treeScrollTop: number;
  tableScrollTop: number;
}

const DEFAULT_FILES_STATE: FilesViewState = {
  expandedFolders: [],
  activeFolderId: null,
  navigatorWidth: 220,
  navigatorCollapsed: false,
  viewMode: "table",
  gridSize: 80,
  treeScrollTop: 0,
  tableScrollTop: 0,
};

// ── Page wrapper ────────────────────────────────────────────────────

interface ResourceFilesPageProps {
  ctx: AppletCtx;
  adapter: FtpDataSource;
}

export default function ResourceFilesPage({
  ctx,
  adapter,
}: ResourceFilesPageProps) {
  const { resourceId } = useTabParams(ctx);

  if (!resourceId) {
    return (
      <div className="page-resource-files flex h-full bg-background flex-col items-center justify-center">
        <p className="opacity-50">No applet selected</p>
      </div>
    );
  }

  return <FtpFileBrowser ctx={ctx} adapter={adapter} resourceId={resourceId} />;
}

// ── Main browser ────────────────────────────────────────────────────

function FtpFileBrowser({
  ctx,
  adapter,
  resourceId,
}: {
  ctx: AppletCtx;
  adapter: FtpDataSource;
  resourceId: string;
}) {
  const [viewState, setViewState] = useViewState<FilesViewState>(
    ctx,
    resourceId,
    "ftp-files",
    DEFAULT_FILES_STATE,
  );
  const source = useMemo(() => createBundleFtpFsSource(adapter, resourceId), [adapter, resourceId]);
  const { resource } = useResource(ctx, resourceId);

  // Resolve the FTP host as a web URL for image previews.
  // Skip for bare IP addresses — they rarely have valid SSL certs and
  // SFTP paths don't map to web paths. Thumbnails will still load via
  // the SFTP backend (useThumbnailPreload).
  const siteUrl = useMemo(() => {
    if (!resource?.configJson) return "";
    try {
      const cfg = JSON.parse(resource.configJson) as Record<string, unknown>;
      const host = (cfg.host as string) || "";
      if (!host) return "";
      if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) return "";
      const protocol = host.endsWith(".local") || host.startsWith("localhost") ? "http" : "https";
      return `${protocol}://${host}`;
    } catch {
      return "";
    }
  }, [resource?.configJson]);

  const cachedData = useMemo(() => getFtpTreeCache(resourceId), [resourceId]);
  const handleDataChange = useCallback(
    (newData: FileNode[]) => setFtpTreeCache(resourceId, newData),
    [resourceId],
  );
  const { data, loadingIds, rootsLoading, loadChildren, reloadFolder, errors } = useAsyncTree({
    source,
    initialData: cachedData,
    onDataChange: handleDataChange,
  });

  // Clean up remote-open temp files when unmounting
  useEffect(() => () => { remoteCloseResource(resourceId); }, [resourceId]);

  // Tree state — restored from session
  const [expanded, setExpanded] = useState<string[]>(viewState.expandedFolders);
  const [pendingFolderId, setPendingFolderId] = useState<string | null>(
    viewState.activeFolderId,
  );
  const [folderSelected, setFolderSelected] = useState<string[]>([]);
  const [activeFolder, setActiveFolder] = useState<FileNode | null>(null);
  const [tableSelected, setTableSelected] = useState<string[]>([]);

  const currentChildren = useMemo(() => {
    if (!activeFolder) return data;
    const resolved = findNodeById(data, activeFolder.id);
    return resolved?.children ?? [];
  }, [data, activeFolder]);

  // Thumbnail preloader: stage image files to temp via FTP download, then
  // resolve local file URLs via convertFileSrc.  This avoids sending large
  // base64 payloads through the multi-hop method IPC which caused
  // METHOD_INTERNAL_ERROR for big screenshots.
  const [thumbnailCache, setThumbnailCache] = useState<Map<string, string>>(new Map());
  const thumbnailCacheRef = useRef<Map<string, string>>(new Map());

  useEffect(() => {
    const imageItems = currentChildren.filter((item) => {
      if (item.type !== "file") return false;
      const ext = getExt(item.name);
      if (!IMAGE_EXTS.has(ext)) return false;
      if (thumbnailCacheRef.current.has(item.id)) return false;
      return true;
    });
    if (imageItems.length === 0) return;

    let cancelled = false;
    (async () => {
      try {
        const paths = imageItems.map((i) => i.id);
        // Call Tauri command directly — bypasses the method dispatch layer
        // which wraps errors as METHOD_INTERNAL_ERROR and adds IPC overhead
        // that causes failures for large file downloads.
        const localPaths = await invoke<string[]>("cmd_ftp_stage_for_drag", {
          resourceId,
          paths,
        });
        if (cancelled || localPaths.length === 0) return;
        for (let i = 0; i < imageItems.length && i < localPaths.length; i++) {
          thumbnailCacheRef.current.set(
            imageItems[i].id,
            convertFileSrc(localPaths[i]),
          );
        }
        setThumbnailCache(new Map(thumbnailCacheRef.current));
      } catch {
        // Staging failed — no thumbnails, degrade to icons silently
      }
    })();
    return () => { cancelled = true; };
  }, [currentChildren, resourceId]);

  const resolveFileUrl = useCallback(
    (node: FileNode) => {
      if (node.type !== "file") return null;
      const ext = getExt(node.name);
      if (!IMAGE_EXTS.has(ext)) return null;
      // Check preloaded thumbnail cache first
      const cached = thumbnailCache.get(node.id);
      if (cached) return cached;
      // Fall back to direct web URL
      if (!siteUrl) return null;
      return `${siteUrl}${node.id}`;
    },
    [siteUrl, thumbnailCache],
  );

  // Navigator width + collapse — restored from session
  const [navWidth, setNavWidth] = useState<number>(viewState.navigatorWidth);
  const [navCollapsed, setNavCollapsed] = useState<boolean>(
    viewState.navigatorCollapsed,
  );

  // View mode — restored from session
  const [viewMode, setViewMode] = useState<FileTableViewMode>(
    viewState.viewMode,
  );
  const [gridSize, setGridSize] = useState<number>(viewState.gridSize);

  // Context menu
  const [ctxMenu, setCtxMenu] = useState<ContextMenuState | null>(null);
  const dismiss = useCallback(() => setCtxMenu(null), []);
  const { buildMenu: buildPaneMenu } = useCommonPaneMenu();
  const confirm = useConfirm();
  const toast = useToast();
  const { openTab } = usePaneActions();
  const paneId = usePaneId();
  const isTabActive = useIsTabActive();
  const dropZoneRootRef = useRef<HTMLDivElement>(null);
  // Inline create & rename
  const [creating, setCreating] = useState<{ type: "file" | "folder" } | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);

  // Footer info
  const [footerInfo, setFooterInfo] = useState<FileTableFooterInfo | null>(null);

  // File preview
  const [previewFile, setPreviewFile] = useState<{
    path: string;
    name: string;
    content: string;
    size: number;
  } | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  // Connection error state
  const [connectError, setConnectError] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);

  // Scroll refs for persistence
  const treeScrollRef = useRef<HTMLUListElement>(null);
  const tableScrollRef = useRef<HTMLDivElement>(null);
  const scrollSaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ── Unified navigator clipboard ────────────────────────────────────
  const rName = resource?.name ?? "FTP";
  const { copy: clipCopy, cut: clipCut, paste: clipPaste, canPaste, pasteLabel, descriptor: clipDescriptor } = useNavigatorClipboard({
    navigatorType: "ftp",
    resourceId,
    resourceName: rName,
  });

  // ── Drag & drop ───────────────────────────────────────────────────
  const { isDropCandidate, markDragSource, clearDragSource } = useDragHighlight(paneId);

  const { handleDragOut: ftpDragOut } = useFtpDragOut(resourceId, rName, markDragSource);
  const [dragFileCount, setDragFileCount] = useState(0);
  const handleDragOut = useCallback((paths: string[]) => {
    ftpDragOut(paths);
    if (paths.length > 1) setDragFileCount(paths.length);
    document.addEventListener("dragend", () => setDragFileCount(0), { once: true });
  }, [ftpDragOut]);
  const dropTargetRef = useRef<string | null>(null);
  const activeFolderId = activeFolder?.id ?? "/";

  useDropZone({
    destType: "ftp",
    destDir: activeFolderId,
    dropTargetRef,
    destResourceId: resourceId,
    destResourceName: rName,
    paneId: paneId ?? undefined,
    dropZoneRef: dropZoneRootRef,
    enabled: !!resourceId,
    onDrop: () => { setDragFileCount(0); reloadFolder(dropTargetRef.current || activeFolderId); },
  });

  // Pane-aware external drag overlay — uses HTML5 dragenter/dragleave
  // on the root element for per-pane targeting (no coordinate math).
  const [isExternalDragOver, setIsExternalDragOver] = useState(false);
  const overlayEnterCountRef = useRef(0);
  const overlayHtml5ActiveRef = useRef(false);
  const overlayIsOverRef = useRef(false);

  useEffect(() => {
    const base = dropZoneRootRef.current;
    if (!resourceId || !base) return;
    // Walk up to [data-pane-id] ancestor for full-pane detection
    const el = base.closest<HTMLElement>("[data-pane-id]") ?? base;

    const onEnter = () => {
      overlayEnterCountRef.current++;
      overlayIsOverRef.current = true;
      overlayHtml5ActiveRef.current = true;
    };
    const onLeave = () => {
      overlayEnterCountRef.current--;
      if (overlayEnterCountRef.current <= 0) {
        overlayEnterCountRef.current = 0;
        overlayIsOverRef.current = false;
      }
    };
    const onDragOver = (e: DragEvent) => { e.preventDefault(); };

    el.addEventListener("dragenter", onEnter);
    el.addEventListener("dragleave", onLeave);
    el.addEventListener("dragover", onDragOver);

    return () => {
      el.removeEventListener("dragenter", onEnter);
      el.removeEventListener("dragleave", onLeave);
      el.removeEventListener("dragover", onDragOver);
      overlayEnterCountRef.current = 0;
      overlayIsOverRef.current = false;
      overlayHtml5ActiveRef.current = false;
    };
  }, [resourceId]);

  useEffect(() => {
    if (!resourceId) return;
    let cancelled = false;
    let unlisten: (() => void) | undefined;

    getCurrentWebview()
      .onDragDropEvent((event) => {
        if (cancelled) return;
        if (event.payload.type === "leave" || event.payload.type === "drop") {
          setIsExternalDragOver(false);
          overlayEnterCountRef.current = 0;
          overlayIsOverRef.current = false;
          overlayHtml5ActiveRef.current = false;
          return;
        }
        if (event.payload.type === "over") {
          const store = getDefaultStore();
          const dragSource = store.get(dragSourcePaneAtom);
          if (dragSource != null && dragSource !== "external") {
            setIsExternalDragOver(false);
            return;
          }
          if (overlayHtml5ActiveRef.current) {
            setIsExternalDragOver(overlayIsOverRef.current);
          } else {
            const el = dropZoneRootRef.current;
            if (!el) return;
            const { x, y } = event.payload.position;
            const rect = el.getBoundingClientRect();
            setIsExternalDragOver(
              x >= rect.left && x <= rect.right &&
              y >= rect.top && y <= rect.bottom,
            );
          }
        }
      })
      .then((fn) => {
        if (cancelled) fn();
        else unlisten = fn;
      });

    return () => { cancelled = true; unlisten?.(); };
  }, [resourceId]);
  // ── Ghost entries (active transfers) ────────────────────────────────
  const transfers = useAtomValue(activeTransfersAtom);
  const ghostKey = transferKey("ftp", resourceId, activeFolderId);
  const ghostEntries = transfers.get(ghostKey);

  // Internal HTML5 drop handler — null guard handles atomic consumption
  // (Tauri handler may have already cleared the atom).
  const handleInternalDrop = useCallback(() => {
    setDragFileCount(0);
    const store = getDefaultStore();
    const descriptor = store.get(navigatorClipboardAtom);
    if (!descriptor) return;
    store.set(navigatorClipboardAtom, null);
    clearDragSource();
    executeTransfer({
      descriptor,
      destType: "ftp",
      destDir: activeFolderId,
      destResourceId: resourceId,
      destResourceName: rName,
    }).then(() => {
      reloadFolder(activeFolderId);
    });
  }, [activeFolderId, resourceId, rName, reloadFolder, clearDragSource]);

  // ── Session persistence effects ────────────────────────────────────

  // Load children for expanded folders that are visible but unloaded
  useEffect(() => {
    for (const id of expanded) {
      const node = findNodeById(data, id);
      if (node && node.type === "folder" && !node.children) {
        loadChildren(id);
      }
    }
  }, [data, expanded, loadChildren]);

  // Restore activeFolder from pending ID once data loads
  useEffect(() => {
    if (pendingFolderId && data.length > 0) {
      const node = findNodeById(data, pendingFolderId);
      if (node) {
        setActiveFolder(node);
        setFolderSelected([node.id]);
        loadChildren(node.id);
        setPendingFolderId(null);
      }
    }
  }, [data, pendingFolderId, loadChildren]);

  // Persist expanded folders
  useEffect(() => {
    setViewState({ expandedFolders: expanded });
  }, [expanded, setViewState]);

  // Persist active folder
  useEffect(() => {
    setViewState({ activeFolderId: activeFolder?.id ?? null });
  }, [activeFolder, setViewState]);

  // Persist navigator width + collapsed
  useEffect(() => {
    setViewState({ navigatorWidth: navWidth, navigatorCollapsed: navCollapsed });
  }, [navWidth, navCollapsed, setViewState]);

  // Persist view mode
  useEffect(() => {
    setViewState({ viewMode });
  }, [viewMode, setViewState]);

  // Persist grid size
  useEffect(() => {
    setViewState({ gridSize });
  }, [gridSize, setViewState]);

  // Restore scroll positions after data loads
  useEffect(() => {
    if (rootsLoading || data.length === 0) return;
    const treeTop = viewState.treeScrollTop;
    const tableTop = viewState.tableScrollTop;
    requestAnimationFrame(() => {
      if (treeTop && treeScrollRef.current) {
        treeScrollRef.current.scrollTop = treeTop;
      }
      if (tableTop && tableScrollRef.current) {
        tableScrollRef.current.scrollTop = tableTop;
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rootsLoading, data.length > 0]);

  // Persist scroll positions (debounced)
  useEffect(() => {
    const treeEl = treeScrollRef.current;
    const tableEl = tableScrollRef.current;

    const saveScroll = () => {
      if (scrollSaveTimer.current) clearTimeout(scrollSaveTimer.current);
      scrollSaveTimer.current = setTimeout(() => {
        setViewState({
          treeScrollTop: treeEl?.scrollTop ?? 0,
          tableScrollTop: tableEl?.scrollTop ?? 0,
        });
      }, 300);
    };

    treeEl?.addEventListener("scroll", saveScroll, { passive: true });
    tableEl?.addEventListener("scroll", saveScroll, { passive: true });
    return () => {
      treeEl?.removeEventListener("scroll", saveScroll);
      tableEl?.removeEventListener("scroll", saveScroll);
      if (scrollSaveTimer.current) clearTimeout(scrollSaveTimer.current);
    };
  }, [setViewState]);

  // ── Connection ─────────────────────────────────────────────────────

  const handleConnect = useCallback(async () => {
    setConnecting(true);
    setConnectError(null);
    try {
      await adapter.connect({ resourceId });
      reloadFolder("/");
    } catch (err: unknown) {
      const msg = extractErrorMessage(err);
      setConnectError(msg);
    } finally {
      setConnecting(false);
    }
  }, [resourceId, reloadFolder]);

  // ── Navigation ─────────────────────────────────────────────────────

  const handleFolderSelect = useCallback(
    (ids: string[], node: FileNode) => {
      setFolderSelected(ids);
      if (node.type === "folder") {
        setActiveFolder(node);
        setTableSelected([]);
        loadChildren(node.id);
      }
    },
    [loadChildren],
  );

  const handleTableNavigate = useCallback(
    (node: FileNode | null) => {
      setActiveFolder(node);
      setTableSelected([]);
      if (node) {
        setFolderSelected([node.id]);
        loadChildren(node.id);
      } else {
        setFolderSelected([]);
      }
    },
    [loadChildren],
  );

  const handleTableSelect = useCallback(
    (ids: string[]) => {
      setTableSelected(ids);
    },
    [],
  );

  // ── FS operations ─────────────────────────────────────────────────

  const handleCreate = useCallback(
    async (name: string, type: "file" | "folder") => {
      const parentId = activeFolder?.id ?? "/";
      const fullPath = `${parentId.replace(/\/$/, "")}/${name}`;
      try {
        if (type === "file") {
          await ftpCreateFile(adapter, resourceId, fullPath);
        } else {
          await ftpCreateDir(adapter, resourceId, fullPath);
        }
        reloadFolder(parentId);
      } catch (e) {
        console.error("Create failed:", e);
      }
      setCreating(null);
    },
    [resourceId, activeFolder, reloadFolder],
  );

  const handleCreateCancel = useCallback(() => {
    setCreating(null);
  }, []);

  const handleRename = useCallback(
    async (id: string, newName: string) => {
      const parentPath = id.substring(0, id.lastIndexOf("/"));
      const newPath = `${parentPath}/${newName}`;
      try {
        await ftpRename(adapter, resourceId, id, newPath);
        reloadFolder(parentPath || "/");
      } catch (e) {
        console.error("Rename failed:", e);
      }
      setRenamingId(null);
    },
    [resourceId, reloadFolder],
  );

  const handleRenameCancel = useCallback(() => {
    setRenamingId(null);
  }, []);

  const handleDelete = useCallback(
    async (node: FileNode) => {
      // Read selection from ref to avoid stale closure when invoked from context menu
      const sel = tableSelectedRef.current;
      // Multi-select aware: if node is in tableSelected, delete all selected
      const toDelete = sel.includes(node.id)
        ? sel.map((id) => findNodeById(data, id)).filter(Boolean) as FileNode[]
        : [node];

      const count = toDelete.length;
      const ok = await confirm({
        title: count > 1 ? `Delete ${count} items?` : `Delete ${node.name}?`,
        description: count > 1
          ? "These items will be permanently deleted from the server."
          : node.type === "folder"
            ? "This will delete the folder and all its contents."
            : "This file will be permanently deleted from the server.",
        confirmLabel: "Delete",
        variant: "danger",
      });
      if (!ok) return;

      const affectedParents = new Set<string>();
      const failures: string[] = [];
      let deleted = 0;
      for (const item of toDelete) {
        try {
          if (item.type === "folder") {
            await ftpDeleteDir(adapter, resourceId, item.id);
          } else {
            await ftpDeleteFile(adapter, resourceId, item.id);
          }
          deleted++;
          const parentPath = item.id.substring(0, item.id.lastIndexOf("/"));
          affectedParents.add(parentPath || "/");
        } catch (e) {
          console.error("Delete failed:", e);
          failures.push(item.name);
        }
      }
      for (const parent of affectedParents) {
        reloadFolder(parent);
      }
      setTableSelected([]);
      if (failures.length > 0) {
        toast({
          title: `Failed to delete ${failures.length} item${failures.length > 1 ? "s" : ""}`,
          message: failures.join(", "),
          severity: "error",
        });
      } else if (deleted > 0) {
        toast({
          title: deleted > 1
            ? `Deleted ${deleted} items`
            : `Deleted ${toDelete[0].name}`,
          severity: "success",
        });
      }
    },
    [resourceId, data, confirm, reloadFolder, toast],
  );

  // ── File open / preview ─────────────────────────────────────────

  const handleOpenFile = useCallback(
    async (node: FileNode) => {
      if (node.type !== "file") return;
      setPreviewLoading(true);
      try {
        const result = await ftpReadFile(adapter, resourceId, node.id);
        setPreviewFile({
          path: node.id,
          name: node.name,
          content: result.content,
          size: result.size,
        });
      } catch {
        /* silently fail */
      } finally {
        setPreviewLoading(false);
      }
    },
    [resourceId],
  );

  const handleOpenInEditor = useCallback(
    async (node: FileNode) => {
      const editorSessionId = crypto.randomUUID();
      try {
        await adapter.appcacheSet({
          namespace: "resource_view_state",
          key: `${resourceId}:editor:${editorSessionId}`,
          value: JSON.stringify({ openFilePath: node.id }),
        });
      } catch (err) {
        console.error("appcache seed failed:", err);
      }
      try {
        await openAppletTab({
          url: `/tab/resource/${resourceId}/editor/${editorSessionId}`,
          title: node.name,
          paneId: paneId ?? undefined,
        });
      } catch (err) {
        console.error("openTab failed:", err);
      }
    },
    [adapter, resourceId, paneId],
  );

  const handleDoubleClick = useCallback(
    (node: FileNode) => {
      if (node.type !== "file") return;
      remoteOpenFile("ftp", resourceId, node.id);
    },
    [resourceId],
  );

  // ── Clipboard keyboard shortcuts (Cmd+C/X/V) ────────────────────
  // Use clipboard events instead of keydown — native macOS Edit menu items
  // (.copy(), .paste(), .cut()) consume the keyboard shortcut before it
  // reaches the webview as a keydown event. Clipboard events still fire.
  // Refs avoid stale closures — handlers always read current values.
  // Only the focused pane handles clipboard events (prevents double-paste).
  const tableSelectedRef = useRef(tableSelected);
  tableSelectedRef.current = tableSelected;
  const folderSelectedRef = useRef(folderSelected);
  folderSelectedRef.current = folderSelected;
  const activeFolderRef = useRef(activeFolder);
  activeFolderRef.current = activeFolder;
  const clipCopyRef = useRef(clipCopy);
  clipCopyRef.current = clipCopy;
  const clipCutRef = useRef(clipCut);
  clipCutRef.current = clipCut;
  const clipPasteRef = useRef(clipPaste);
  clipPasteRef.current = clipPaste;
  const clipDescriptorRef = useRef(clipDescriptor);
  clipDescriptorRef.current = clipDescriptor;

  // Listen for cross-pane reload signals (e.g. after cut-paste source deletion)
  const reloadSignal = useAtomValue(folderReloadSignalAtom);
  useEffect(() => {
    if (reloadSignal && reloadSignal.navigatorType === "ftp" && reloadSignal.resourceId === resourceId) {
      reloadFolder(reloadSignal.folder);
    }
  }, [reloadSignal, resourceId, reloadFolder]);

  // Cut items visual feedback — dim items that are cut from this resource
  const cutItemIds = useMemo(() => {
    if (clipDescriptor?.mode === "cut" && clipDescriptor.sourceType === "ftp" && clipDescriptor.sourceResourceId === resourceId) {
      return new Set(clipDescriptor.items.map((i) => i.id));
    }
    return undefined;
  }, [clipDescriptor, resourceId]);

  useEffect(() => {
    const isFocused = () => paneId === getDefaultStore().get(focusedPaneIdAtom);

    const isEditable = () => {
      const el = document.activeElement;
      if (!el) return false;
      const tag = el.tagName.toLowerCase();
      return tag === "input" || tag === "textarea" || (el as HTMLElement).isContentEditable;
    };

    const getSelectedIds = () => {
      const ts = tableSelectedRef.current;
      const fs = folderSelectedRef.current;
      return ts.length > 0 ? ts : fs;
    };

    const handleCopy = (e: ClipboardEvent) => {
      if (!isFocused() || isEditable()) return;
      const ids = getSelectedIds();
      if (ids.length === 0) return;
      e.preventDefault();
      const items: TransferItem[] = ids.map((id) => ({
        id,
        name: pathBasename(id, id),
        type: "file" as const,
      }));
      clipCopyRef.current(items);
    };

    const handleCut = (e: ClipboardEvent) => {
      if (!isFocused() || isEditable()) return;
      const ids = getSelectedIds();
      if (ids.length === 0) return;
      e.preventDefault();
      const items: TransferItem[] = ids.map((id) => ({
        id,
        name: pathBasename(id, id),
        type: "file" as const,
      }));
      clipCutRef.current(items);
    };

    const handlePaste = (e: ClipboardEvent) => {
      if (!isFocused() || isEditable()) return;
      e.preventDefault();
      const destFolder = activeFolderRef.current?.id ?? "/";
      const preDesc = clipDescriptorRef.current;
      clipPasteRef.current(destFolder, resourceId, rName).then(() => {
        reloadFolder(destFolder);
        // After a cut-paste from the same FTP resource, reload the source folder too
        if (preDesc?.mode === "cut" && preDesc.sourceType === "ftp" && preDesc.sourceResourceId === resourceId) {
          const srcFolder = preDesc.items[0]?.id?.substring(0, preDesc.items[0].id.lastIndexOf("/")) || "/";
          if (srcFolder !== destFolder) reloadFolder(srcFolder);
        }
      }).catch((err) => console.error("[ftp-files:paste] error", err));
    };

    document.addEventListener("copy", handleCopy);
    document.addEventListener("cut", handleCut);
    document.addEventListener("paste", handlePaste);
    return () => {
      document.removeEventListener("copy", handleCopy);
      document.removeEventListener("cut", handleCut);
      document.removeEventListener("paste", handlePaste);
    };
  }, [paneId, resourceId, rName, reloadFolder]);

  // ── Context menus ───────────────────────────────────────────────

  const handleFileContextMenu = useCallback(
    (node: FileNode, event: React.MouseEvent) => {
      event.stopPropagation();
      // Snapshot selection at context-menu-open time to avoid stale closures
      const selSnap = [...tableSelectedRef.current];
      const items: ContextMenuItem[] = [];
      const ext = getExt(node.name);

      if (node.type === "file") {
        if (CODE_TEXT_EXTS.has(ext)) {
          items.push({
            label: "Open in Editor",
            icon: FileCode,
            onAction: () => { dismiss(); handleOpenInEditor(node); },
          });
        }
        if (IMAGE_EXTS.has(ext)) {
          items.push({
            label: "Preview",
            icon: Eye,
            onAction: () => { dismiss(); handleOpenFile(node); },
          });
        }
        items.push({
          label: "Open with Default App",
          icon: ExternalLink,
          onAction: () => { dismiss(); remoteOpenFile("ftp", resourceId, node.id); },
        });
        items.push({ label: "", separator: true, onAction: () => {} });
        items.push(
          {
            label: "Copy Path",
            icon: Copy,
            onAction: () => { dismiss(); navigator.clipboard.writeText(node.id); },
          },
          {
            label: "Copy Name",
            icon: Copy,
            onAction: () => { dismiss(); navigator.clipboard.writeText(node.name); },
          },
          { label: "", separator: true, onAction: () => {} },
          {
            label: "Copy",
            icon: Copy,
            shortcut: "⌘C",
            onAction: () => {
              dismiss();
              clipCopy([{ id: node.id, name: node.name, type: "file" as const }]);
            },
          },
          {
            label: "Cut",
            icon: Scissors,
            shortcut: "⌘X",
            onAction: () => {
              dismiss();
              clipCut([{ id: node.id, name: node.name, type: "file" as const }]);
            },
          },
          { label: "", separator: true, onAction: () => {} },
          {
            label: "Rename",
            icon: Pencil,
            onAction: () => { dismiss(); setRenamingId(node.id); },
          },
          {
            label: "Delete",
            icon: Trash2,
            danger: true,
            onAction: async () => {
              dismiss();
              const toDelete = selSnap.includes(node.id)
                ? selSnap.map((id) => findNodeById(data, id)).filter(Boolean) as FileNode[]
                : [node];
              const count = toDelete.length;
              const ok = await confirm({
                title: count > 1 ? `Delete ${count} items?` : `Delete ${node.name}?`,
                description: count > 1
                  ? "These items will be permanently deleted from the server."
                  : node.type === "folder"
                    ? "This will delete the folder and all its contents."
                    : "This file will be permanently deleted from the server.",
                confirmLabel: "Delete",
                variant: "danger",
              });
              if (!ok) return;
              const affectedParents = new Set<string>();
              for (const item of toDelete) {
                try {
                  if (item.type === "folder") {
                    await ftpDeleteDir(adapter, resourceId, item.id);
                  } else {
                    await ftpDeleteFile(adapter, resourceId, item.id);
                  }
                  const parentPath = item.id.substring(0, item.id.lastIndexOf("/"));
                  affectedParents.add(parentPath || "/");
                } catch (e) {
                  console.error("Delete failed:", e);
                }
              }
              for (const parent of affectedParents) {
                reloadFolder(parent);
              }
              setTableSelected([]);
            },
          },
        );
      } else {
        items.push(
          {
            label: "Open",
            icon: FolderOpen,
            onAction: () => { dismiss(); handleTableNavigate(node); },
          },
          {
            label: "New File",
            icon: FilePlus,
            onAction: () => { dismiss(); handleTableNavigate(node); setCreating({ type: "file" }); },
          },
          {
            label: "New Folder",
            icon: FolderPlus,
            onAction: () => { dismiss(); handleTableNavigate(node); setCreating({ type: "folder" }); },
          },
          { label: "", separator: true, onAction: () => {} },
          {
            label: "Refresh",
            icon: RefreshCw,
            onAction: () => { dismiss(); reloadFolder(node.id); },
          },
          {
            label: "Copy Path",
            icon: Copy,
            onAction: () => { dismiss(); navigator.clipboard.writeText(node.id); },
          },
          { label: "", separator: true, onAction: () => {} },
          {
            label: "Copy",
            icon: Copy,
            shortcut: "⌘C",
            onAction: () => {
              dismiss();
              clipCopy([{ id: node.id, name: node.name, type: "folder" as const }]);
            },
          },
          {
            label: "Cut",
            icon: Scissors,
            shortcut: "⌘X",
            onAction: () => {
              dismiss();
              clipCut([{ id: node.id, name: node.name, type: "folder" as const }]);
            },
          },
        );

        if (canPaste) {
          items.push({
            label: pasteLabel,
            icon: ClipboardPaste,
            shortcut: "⌘V",
            onAction: () => {
              dismiss();
              clipPaste(node.id, resourceId, rName).then(() => {
                reloadFolder(node.id);
              });
            },
          });
        }

        items.push(
          { label: "", separator: true, onAction: () => {} },
          {
            label: "Rename",
            icon: Pencil,
            onAction: () => { dismiss(); setRenamingId(node.id); },
          },
          {
            label: "Delete",
            icon: Trash2,
            danger: true,
            onAction: async () => {
              dismiss();
              const toDelete = selSnap.includes(node.id)
                ? selSnap.map((id) => findNodeById(data, id)).filter(Boolean) as FileNode[]
                : [node];
              const count = toDelete.length;
              const ok = await confirm({
                title: count > 1 ? `Delete ${count} items?` : `Delete ${node.name}?`,
                description: count > 1
                  ? "These items will be permanently deleted from the server."
                  : node.type === "folder"
                    ? "This will delete the folder and all its contents."
                    : "This file will be permanently deleted from the server.",
                confirmLabel: "Delete",
                variant: "danger",
              });
              if (!ok) return;
              const affectedParents = new Set<string>();
              for (const item of toDelete) {
                try {
                  if (item.type === "folder") {
                    await ftpDeleteDir(adapter, resourceId, item.id);
                  } else {
                    await ftpDeleteFile(adapter, resourceId, item.id);
                  }
                  const parentPath = item.id.substring(0, item.id.lastIndexOf("/"));
                  affectedParents.add(parentPath || "/");
                } catch (e) {
                  console.error("Delete failed:", e);
                }
              }
              for (const parent of affectedParents) {
                reloadFolder(parent);
              }
              setTableSelected([]);
            },
          },
        );
      }

      setCtxMenu({
        x: event.clientX,
        y: event.clientY,
        items: buildPaneMenu(dismiss, items),
      });
    },
    [resourceId, rName, handleOpenInEditor, handleOpenFile, handleTableNavigate, handleDelete, reloadFolder, dismiss, buildPaneMenu, clipCopy, clipCut, clipPaste, canPaste, pasteLabel],
  );

  const handleEmptyContextMenu = useCallback(
    (event: React.MouseEvent) => {
      event.stopPropagation();
      const destFolder = activeFolder?.id ?? "/";
      const items: ContextMenuItem[] = [
        {
          label: "New File",
          icon: FilePlus,
          onAction: () => { dismiss(); setCreating({ type: "file" }); },
        },
        {
          label: "New Folder",
          icon: FolderPlus,
          onAction: () => { dismiss(); setCreating({ type: "folder" }); },
        },
        { label: "", separator: true, onAction: () => {} },
        {
          label: "Refresh",
          icon: RefreshCw,
          onAction: () => { dismiss(); reloadFolder(destFolder); },
        },
      ];

      if (canPaste) {
        items.push(
          { label: "", separator: true, onAction: () => {} },
          {
            label: pasteLabel,
            icon: ClipboardPaste,
            shortcut: "⌘V",
            onAction: () => {
              dismiss();
              clipPaste(destFolder, resourceId, rName).then(() => {
                reloadFolder(destFolder);
              });
            },
          },
        );
      }

      setCtxMenu({
        x: event.clientX,
        y: event.clientY,
        items: buildPaneMenu(dismiss, items),
      });
    },
    [activeFolder, dismiss, reloadFolder, buildPaneMenu, canPaste, pasteLabel, clipPaste, resourceId, rName],
  );

  // ── Early-return states ─────────────────────────────────────────

  const rootError = errors.size > 0 ? errors.values().next().value : null;

  if (rootError || connectError) {
    const errorMsg = connectError || extractErrorMessage(rootError);
    return (
      <div className="page-resource-files flex h-full bg-background flex-col items-center justify-center gap-3">
        <AlertCircle size={32} className="opacity-70" />
        <p className="font-medium">Connection Failed</p>
        <p className="max-w-sm text-center opacity-70">{errorMsg}</p>
        <Button
          variant="outline"
          size="sm"
          onClick={handleConnect}
          disabled={connecting}
        >
          {connecting ? (
            <Loader2 size={14} className="animate-spin" />
          ) : (
            <RefreshCw size={14} />
          )}
          {connecting ? "Connecting..." : "Retry Connection"}
        </Button>
      </div>
    );
  }

  if (rootsLoading) {
    return (
      <div className="page-resource-files flex h-full bg-background flex-col items-center justify-center gap-2">
        <Loader2 size={20} className="animate-spin opacity-70" />
        <p className="opacity-70">Connecting to server...</p>
      </div>
    );
  }

  if (data.length === 0) {
    return (
      <div className="page-resource-files flex h-full bg-background flex-col items-center justify-center gap-2">
        <p className="font-medium">No files found</p>
        <p className="opacity-70">The server root directory is empty.</p>
      </div>
    );
  }

  const resolvedFolder = activeFolder
    ? findNodeById(data, activeFolder.id) ?? activeFolder
    : null;

  // ── Preview panel renderer ──────────────────────────────────────

  const renderPreview = () => {
    if (!previewFile) return null;
    const ext = getExt(previewFile.name);
    const isImage = IMAGE_EXTS.has(ext);

    return (
      <div className="flex flex-1 flex-col min-h-0 min-w-0">
        <div className="flex shrink-0 items-center justify-between border-b border-border px-2.5" style={{ height: "var(--toolbar-height)" }}>
          <div className="flex items-center gap-1.5 text-xs opacity-70 min-w-0">
            {isImage ? <Eye className="size-3.5 shrink-0" /> : <FileCode className="size-3.5 shrink-0" />}
            <span className="truncate">{previewFile.name}</span>
          </div>
          <button
            onClick={() => setPreviewFile(null)}
            className="flex size-5 items-center justify-center rounded hover:bg-foreground/[0.06]"
            title="Close preview"
          >
            <X className="size-3.5" />
          </button>
        </div>
        <div className="flex-1 overflow-auto p-3">
          {isImage ? (
            <img
              src={`data:image/${ext === "svg" ? "svg+xml" : ext};base64,${previewFile.content}`}
              alt={previewFile.name}
              className="max-w-full max-h-full object-contain"
            />
          ) : (
            <pre className="whitespace-pre-wrap break-words leading-relaxed">
              {atob(previewFile.content)}
            </pre>
          )}
        </div>
      </div>
    );
  };

  return (
    <div
      ref={dropZoneRootRef}
      className="fn--ftp page-resource-files absolute inset-0 flex select-none bg-background"
      data-fn-type="ftp"
    >
      {(isExternalDragOver || isDropCandidate) && (
        <div className={`absolute inset-0 z-50 border-2 pointer-events-none ${isExternalDragOver ? "border-primary/40" : "border-primary/15"}`} />
      )}
      {dragFileCount > 1 && (
        <div className="page-resource-files__drag-badge absolute bottom-2 left-1/2 -translate-x-1/2 z-50 pointer-events-none flex items-center gap-1.5 px-3 py-1 rounded-full bg-primary text-primary-foreground shadow-lg">
          <span className="font-semibold">{dragFileCount}</span>
          <span className="opacity-80">files selected</span>
        </div>
      )}
      {/* Left panel - Folder tree */}
      <div className="flex shrink-0 flex-col min-h-0">
        <FileNavigator
          data={data}
          foldersOnly
          loadingIds={loadingIds}
          selected={folderSelected}
          onSelect={handleFolderSelect}
          expanded={expanded}
          onExpand={setExpanded}
          onContextMenu={handleFileContextMenu}
          onEmptyContextMenu={handleEmptyContextMenu}
          onDragOutStart={handleDragOut}
          dropTargetRef={dropTargetRef}
          indentSize={16}
          fitParent
          resizable
          resizeEdge="right"
          width={navWidth}
          onResize={setNavWidth}
          minWidth={120}
          maxWidth={400}
          collapsible
          collapsed={navCollapsed}
          onCollapsedChange={setNavCollapsed}
          scrollRef={treeScrollRef}
          headerActions={
            <button
              onClick={() => reloadFolder("/")}
              className="flex items-center justify-center w-6 h-6 rounded-md opacity-40 hover:opacity-80 hover:bg-foreground/[0.06]"
              title="Refresh"
              disabled={loadingIds.has("/")}
            >
              <RefreshCw size={14} className={loadingIds.has("/") ? "animate-spin" : ""} />
            </button>
          }
        />
      </div>

      {/* Right panel - File table or preview */}
      <div className="flex flex-1 flex-col min-h-0 min-w-0">
        {previewLoading && (
          <div className="absolute inset-0 z-10 flex items-center justify-center bg-background/80">
            <Loader2 size={20} className="animate-spin opacity-70" />
          </div>
        )}
        {previewFile ? (
          renderPreview()
        ) : (
          <FileTable
            node={resolvedFolder}
            rootData={data}
            onNavigate={handleTableNavigate}
            selected={tableSelected}
            onSelect={handleTableSelect}
            onDoubleClick={handleDoubleClick}
            onContextMenu={handleFileContextMenu}
            onEmptyContextMenu={handleEmptyContextMenu}
            onDragOutStart={handleDragOut}
            preventDefaultDrag={false}
            multiSelect
            loadingIds={loadingIds}
            creating={creating}
            onCreate={handleCreate}
            onCreateCancel={handleCreateCancel}
            renamingId={renamingId}
            onRename={handleRename}
            onRenameCancel={handleRenameCancel}
            resolveFileUrl={resolveFileUrl}
            scrollRef={tableScrollRef}
            viewMode={viewMode}
            onViewModeChange={setViewMode}
            gridSize={gridSize}
            onGridSizeChange={setGridSize}
            ghostEntries={ghostEntries}
            onInternalDrop={handleInternalDrop}
            cutItemIds={cutItemIds}
            headerActions={
              <div className="flex items-center gap-0.5 shrink-0">
                <button
                  onClick={() => setCreating({ type: "file" })}
                  className="flex size-7 items-center justify-center rounded-md hover:bg-foreground/[0.06]"
                  title="New File"
                >
                  <FilePlus className="size-4" />
                </button>
                <button
                  onClick={() => setCreating({ type: "folder" })}
                  className="flex size-7 items-center justify-center rounded-md hover:bg-foreground/[0.06]"
                  title="New Folder"
                >
                  <FolderPlus className="size-4" />
                </button>
              </div>
            }
            hideFooter
            onFooterInfo={setFooterInfo}
            className="flex-1"
          />
        )}
      </div>

      <PaneFooterPortal
        connectionInfo={
          <span>
            {resource?.provider === "sftp" ? "SFTP" : "FTP"}
            {" · "}
            {rootsLoading ? "Connecting…" : errors.size > 0 ? "Disconnected" : "Connected"}
          </span>
        }
        label={activeFolder?.name ?? "Root"}
        right={
          <>
            {footerInfo && (() => {
              const parts: string[] = [];
              if (footerInfo.folderCount > 0) parts.push(`${footerInfo.folderCount} folder${footerInfo.folderCount !== 1 ? "s" : ""}`);
              if (footerInfo.fileCount > 0) parts.push(`${footerInfo.fileCount} file${footerInfo.fileCount !== 1 ? "s" : ""}`);
              return (
                <>
                  <span>{parts.join(", ") || "Empty"}</span>
                  {footerInfo.selectedCount > 0 && <span>{footerInfo.selectedCount} selected</span>}
                  {footerInfo.isFiltered && (
                    <span>{footerInfo.filteredCount} match{footerInfo.filteredCount !== 1 ? "es" : ""}</span>
                  )}
                </>
              );
            })()}
            {viewMode === "grid" && (
              <input
                type="range"
                min={60}
                max={200}
                value={gridSize}
                onChange={(e) => setGridSize(Number(e.target.value))}
                className="w-24 h-1 appearance-none rounded-full bg-foreground/[0.08] accent-foreground/40 cursor-pointer [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-2.5 [&::-webkit-slider-thumb]:h-2.5 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-foreground/50"
              />
            )}
          </>
        }
      />

      {/* Context Menu */}
      <ContextMenu state={ctxMenu} onClose={() => setCtxMenu(null)} />
    </div>
  );
}
