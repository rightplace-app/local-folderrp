// REWIRED: cp'd verbatim from apps/rightplace-core/src/pages/project/resource/ResourceLocalFolderPage.tsx.
// Imports rewired to bundle-local sources; `invoke()` calls swapped for
// adapter / `ctx.hooks.*`. Page now takes `{ ctx, adapter }` props.
import { useState, useMemo, useCallback, useEffect, useRef } from "react";
import { useSetAtom, useAtom } from "jotai";
import {
  navigatorWidthAtom,
  navigatorCollapsedAtom,
  expandedFoldersAtom,
  folderSelectedAtom,
  activeFolderIdAtom,
  tableSelectedAtom,
  viewModeAtom,
  gridSizeAtom,
} from "../state/atoms.js";
import type { AppletCtx, SidebarModel } from "@rightplace/applet-sdk/v2";
import { useSidebarHost } from "@rightplace/applet-sdk/v2";
import { useConfirm, ContextMenu, Button } from "@rightplace/ui";
import type { ContextMenuState, ContextMenuItem } from "@rightplace/ui";
import { useAsyncTree, useAsyncSearch, FileNavigator, findNodeById, FileTable } from "@rightplace/file-navigator";
import type { FileNode, FileTableViewMode, FileTableFooterInfo, FavouriteItem, AsyncFileSource } from "@rightplace/file-navigator";
import {
  buildLocalFolderSidebarModel,
  dispatchLocalFolderSidebarAction,
  type LocalFolderSidebarMode,
} from "./local-folder-host-sidebar.js";
import {
  createBundleFsSource,
  type FsAdapter,
  createFile,
  createFolder,
  trashEntry,
  renameEntry,
  moveFiles,
  copyFiles,
} from "./lib/bundle-fs-source.js";
import {
  selectedFileInfoAtom,
  navigatorClipboardAtom,
  dragSourcePaneAtom,
  pathBasename,
  useTabParams,
  usePaneActions,
  usePaneId,
  useIsTabActive,
  useTabProject,
  useResource,
  useDropZone,
  useCommonPaneMenu,
  useNavigatorClipboard,
  copyFilesToClipboard,
  executeTransfer,
  type TransferItem,
  type TransferDescriptor,
} from "../host-stubs/index.js";
import type { LocalFolderDataSource } from "../adapter/index.js";
import type { LocalFolderListingCache } from "../listing-cache.js";
import { buildCodeAppletTabPath, findCodeEditorTarget } from "./code-editor-target.js";
import { useFileTableScroll } from "../state/use-file-table-scroll.js";
import { getDefaultStore } from "jotai";
import {
  FilePlus, FolderPlus, Pencil, Trash2, Copy, Scissors,
  ClipboardPaste, RefreshCw, FolderOpen, FileCode, ExternalLink,
  Star, StarOff, ImageIcon, Upload, FileText, ArrowLeft,
} from "lucide-react";

// ── Helpers ──

function getAncestorPath(nodes: FileNode[], targetId: string): string[] {
  function walk(list: FileNode[], path: string[]): string[] | null {
    for (const node of list) {
      if (node.id === targetId) return [...path, node.id];
      if (node.type === "folder" && node.children) {
        const found = walk(node.children, [...path, node.id]);
        if (found) return found;
      }
    }
    return null;
  }
  return walk(nodes, []) ?? [];
}

const CODE_TEXT_EXTS = new Set([
  "js", "jsx", "ts", "tsx", "json", "html", "css", "scss", "md",
  "yaml", "yml", "xml", "sql", "py", "rs", "go", "toml", "sh", "bash",
  "php", "rb", "java", "c", "cpp", "h", "hpp", "swift", "kt", "lua",
  "r", "svg", "txt", "log", "env", "gitignore", "dockerignore",
  "makefile", "cmake", "gradle", "ini", "cfg", "conf", "csv", "tsv",
]);
const IMAGE_EXTS = new Set(["png", "jpg", "jpeg", "gif", "webp", "bmp", "ico", "svg", "avif"]);
function extOf(name: string) { return name.split(".").pop()?.toLowerCase() ?? ""; }
function isCodeOrTextFile(name: string) { return CODE_TEXT_EXTS.has(extOf(name)); }
function isImageFile(name: string) { return IMAGE_EXTS.has(extOf(name)); }
const PDF_EXTS = new Set(["pdf"]);
function imageMime(name: string) {
  const ext = extOf(name);
  return ext === "svg" ? "image/svg+xml" : ext === "jpg" ? "image/jpeg" : `image/${ext}`;
}
function isPdfFile(name: string) { return PDF_EXTS.has(extOf(name)); }


// ── Component ──

interface ResourceLocalFolderPageProps {
  ctx: AppletCtx;
  adapter: LocalFolderDataSource;
  listingCache: LocalFolderListingCache;
  /** Forwarded from App.tsx — false until the slot's first hydrate
   *  resolves. The active-folder restore effect gates on this so it
   *  reads the persisted `activeFolderIdAtom` value, not the default. */
  hydrated?: boolean;
}

export default function ResourceLocalFolderPage(props: ResourceLocalFolderPageProps) {
  const { resourceId } = useTabParams(props.ctx);
  const { resource } = useResource(props.ctx, resourceId);
  const config = useMemo(() => {
    try { return JSON.parse(resource?.configJson ?? "{}"); }
    catch { return {}; }
  }, [resource?.configJson]);
  const rootPath: string = (config as { rootPath?: string }).rootPath ?? "";
  if (!rootPath) {
    return <div className="flex-1 flex items-center justify-center opacity-70">No folder path configured</div>;
  }

  return <LocalFolderBrowser key={rootPath} {...props} config={config} rootPath={rootPath} />;
}

function LocalFolderBrowser({
  ctx,
  adapter,
  listingCache,
  hydrated = true,
  config,
  rootPath,
}: ResourceLocalFolderPageProps & { config: Record<string, unknown>; rootPath: string }) {
  const { resourceId } = useTabParams(ctx);

  // PDF viewer state

  // Favourites state
  const [favourites, setFavourites] = useState<FavouriteItem[]>(
    (config as { favourites?: FavouriteItem[] }).favourites ?? [],
  );
  const [missingFavouriteIds, setMissingFavouriteIds] = useState<Set<string>>(new Set());

  // Sync favourites from config when resource changes
  useEffect(() => {
    setFavourites(
      (config as { favourites?: FavouriteItem[] }).favourites ?? [],
    );
  }, [config]);

  // Check for missing favourites whenever favourites change
  useEffect(() => {
    if (favourites.length === 0) { setMissingFavouriteIds(new Set()); return; }
    let cancelled = false;
    (async () => {
      const missing = new Set<string>();
      for (const fav of favourites) {
        try {
          await adapter.stat({ path: fav.id, basePath: rootPath });
        } catch {
          missing.add(fav.id);
        }
      }
      if (!cancelled) setMissingFavouriteIds(missing);
    })();
    return () => { cancelled = true; };
  }, [favourites, rootPath]);

  const persistFavourites = useCallback(async (newFavs: FavouriteItem[]) => {
    setFavourites(newFavs);
    if (!resourceId) return;
    try {
      const newConfig = { ...config, favourites: newFavs };
      await adapter.updateResource({
        id: resourceId,
        configJson: JSON.stringify(newConfig),
      });
    } catch (err) {
      console.error("Failed to persist favourites:", err);
    }
  }, [resourceId, config, adapter]);

  const addFavourites = useCallback((nodes: FavouriteItem[]) => {
    const added = nodes.filter((n, i) =>
      !favourites.some(f => f.id === n.id) && nodes.findIndex(m => m.id === n.id) === i);
    if (added.length === 0) return;
    persistFavourites([
      ...favourites,
      ...added.map(n => ({ id: n.id, name: n.name, type: n.type })),
    ]);
  }, [favourites, persistFavourites]);

  const removeFavourites = useCallback((ids: string[]) => {
    const drop = new Set(ids);
    persistFavourites(favourites.filter(f => !drop.has(f.id)));
  }, [favourites, persistFavourites]);

  const removeFavourite = useCallback((id: string) => {
    removeFavourites([id]);
  }, [removeFavourites]);

  const isFavourite = useCallback((id: string) => {
    return favourites.some(f => f.id === id);
  }, [favourites]);

  // Persisted UI state — backed by `defineAppletState` atoms via the
  // App.tsx-mounted Provider. Plain jotai hooks resolve to the per-
  // resource scoped store. activeFolderId is the most user-visible bit
  // (the "current folder location") — it MUST restore on reload.
  const [expanded, setExpanded] = useAtom(expandedFoldersAtom);
  const [folderSelected, setFolderSelected] = useAtom(folderSelectedAtom);
  const [activeFolderId, setActiveFolderId] = useAtom(activeFolderIdAtom);
  const [tableSelected, setTableSelected] = useAtom(tableSelectedAtom);
  const [navWidth, setNavWidth] = useAtom(navigatorWidthAtom);
  const [navCollapsed, setNavCollapsed] = useAtom(navigatorCollapsedAtom);
  const [viewMode, setViewMode] = useAtom(viewModeAtom);
  const [gridSize, setGridSize] = useAtom(gridSizeAtom);
  const tableSelectedRef = useRef(tableSelected);
  tableSelectedRef.current = tableSelected;
  // Bumped when a background re-read finds a change, so the tree source is rebuilt from the
  // refreshed listings.
  const [listingVersion, setListingVersion] = useState(0);
  // Async tree source
  const { source, initialData } = useMemo(() => {
    const fs = createBundleFsSource(adapter as unknown as FsAdapter, rootPath);
    const cachedRoots = listingCache.peek(rootPath, rootPath);
    const restored = cachedRoots && listingCache.withCachedChildren(rootPath, rootPath, cachedRoots);
    const source: AsyncFileSource = {
      async fetchRoots(options) {
        if (options?.foldersOnly) return fs.fetchRoots(options);
        const roots = await listingCache.read(rootPath, rootPath, () => fs.fetchRoots(options));
        if (restored && roots === cachedRoots) return restored;
        return listingCache.withCachedChildren(rootPath, rootPath, roots);
      },
      async fetchChildren(path, options) {
        if (options?.foldersOnly) return fs.fetchChildren(path, options);
        const children = await listingCache.read(rootPath, path, () => fs.fetchChildren(path, options));
        return listingCache.withCachedChildren(rootPath, path, children);
      },
    };
    return { source, initialData: restored };
  }, [adapter, rootPath, listingCache, listingVersion]);
  const { data, loadingIds, rootsLoading, loadChildren, reloadFolder: reloadTreeFolder } = useAsyncTree({
    source,
    initialData,
  });
  const reloadFolder = useCallback((path: string) => {
    listingCache.clear();
    return reloadTreeFolder(path || rootPath);
  }, [listingCache, reloadTreeFolder, rootPath]);

  // Resolved active folder node — derived from the persisted id once the
  // tree has loaded. Kept as React state because callers compare object
  // identity (and `useAsyncTree` returns fresh node objects on reload).
  const [activeFolder, setActiveFolder] = useState<FileNode | null>(null);
  const tableScroll = useFileTableScroll(
    JSON.stringify([rootPath, activeFolder?.id ?? null, viewMode]),
    hydrated && !rootsLoading && (activeFolder?.id ?? null) === activeFolderId
      && (!activeFolder || activeFolder.children !== undefined),
  );
  const [footerInfo, setFooterInfo] = useState<FileTableFooterInfo | null>(null);
  const setSelectedFileInfoAtom = useSetAtom(selectedFileInfoAtom);
  // The Files panel is another frame: the selection goes to it on the `selection` topic.
  const setSelectedFileInfo = useCallback((info: Parameters<typeof setSelectedFileInfoAtom>[0]) => {
    setSelectedFileInfoAtom(info);
    ctx.views?.post("selection", typeof info === "function" ? null : info ?? null);
  }, [ctx, setSelectedFileInfoAtom]);
  const [ctxMenu, setCtxMenu] = useState<ContextMenuState | null>(null);
  const dismiss = useCallback(() => setCtxMenu(null), []);
  const { buildMenu: buildPaneMenu } = useCommonPaneMenu();
  const confirm = useConfirm();
  const { copy, cut, paste, canPaste, pasteLabel } = useNavigatorClipboard({ navigatorType: "local" });
  const { openTab } = usePaneActions();
  const paneId = usePaneId();
  const isTabActive = useIsTabActive();

  // A folder can change outside this page (a file added in a subfolder by another program or
  // Applet), and the listings are kept between visits. Re-read every listed folder whenever the
  // page is shown or the window regains focus, and rebuild the tree only if something differs.
  useEffect(() => {
    if (!hydrated || !isTabActive) return;
    let cancelled = false;
    let running = false;
    let lastRun = 0;
    const revalidate = () => {
      if (running || document.visibilityState === "hidden" || Date.now() - lastRun < 1000) return;
      running = true;
      lastRun = Date.now();
      const fs = createBundleFsSource(adapter as unknown as FsAdapter, rootPath);
      void listingCache
        .refresh(rootPath, (path) => (path === rootPath ? fs.fetchRoots() : fs.fetchChildren(path)))
        .then((changed) => { if (changed && !cancelled) setListingVersion((v) => v + 1); })
        .catch(() => {})
        .finally(() => { running = false; });
    };
    revalidate();
    // The host does not watch an external folder, so a change made while this page stays in
    // view (a terminal or an agent working beside it) is only seen by asking again.
    const timer = window.setInterval(revalidate, 4000);
    window.addEventListener("focus", revalidate);
    document.addEventListener("visibilitychange", revalidate);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener("focus", revalidate);
      document.removeEventListener("visibilitychange", revalidate);
    };
  }, [hydrated, isTabActive, adapter, rootPath, listingCache]);
  const tabProject = useTabProject();
  const dropZoneRootRef = useRef<HTMLDivElement>(null);
  const [dragFileCount, setDragFileCount] = useState(0);

  // Files open in the system's default app (ctx.sdk.localFiles).
  const openInDefaultApp = useCallback(
    (node: FileNode) => {
      ctx.sdk.localFiles?.openPath(node.id).catch(() => {});
    },
    [ctx],
  );

  // Coding files open in a new tab of the Code Applet whose folder contains them.
  const openInCodeEditor = useCallback(
    async (node: FileNode) => {
      try {
        const target = await findCodeEditorTarget(ctx, node.id);
        if (target && typeof ctx.sdk.workspaces?.openResource === "function") {
          await ctx.sdk.workspaces.openResource({
            resourceId: target.resourceId,
            appletId: "@rightplace/code",
            tabPath: buildCodeAppletTabPath(target.resourceId, target.relativeFile, crypto.randomUUID()),
          });
          return;
        }
      } catch (err) {
        console.error("[local-folder] Open in Code Editor failed:", err);
      }
      openInDefaultApp(node);
    },
    [ctx, openInDefaultApp],
  );

  const handleDoubleClick = useCallback(
    (node: FileNode) => {
      if (node.type !== "file") return;
      if (isCodeOrTextFile(node.name)) openInCodeEditor(node);
      else openInDefaultApp(node);
    },
    [openInCodeEditor, openInDefaultApp],
  );

  // Clear file info on unmount
  useEffect(() => {
    return () => setSelectedFileInfo(null);
  }, [setSelectedFileInfo]);

  // Creating / renaming state
  const [creating, setCreating] = useState<{ parentId: string; type: "file" | "folder" } | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [sidebarMode, setSidebarMode] = useState<LocalFolderSidebarMode>("nav");
  const [sidebarQuery, setSidebarQuery] = useState("");
  const [favouriteSelection, setFavouriteSelection] = useState<string[]>([]);

  // Restore guard for the active-folder one-shot below. Declared up
  // here so the mirror effect (next) can read it — JS const TDZ would
  // throw if we tried to reference it from a closure before
  // initialization. The effect callbacks all run AFTER all hooks
  // initialize, so referencing it is safe at callback-time.
  const folderRestoredRef = useRef(false);

  // Mirror the resolved active folder back into the persisted atom so
  // selecting a folder via the tree (which calls setActiveFolder) gets
  // remembered. Persistence of the other fields (expanded, navWidth,
  // viewMode, etc) is automatic because they're already atom-backed.
  //
  // CRITICAL: skip the mount-time null fire. activeFolder starts at
  // null and the restore effect (further down) hasn't run yet. Without
  // this guard the mirror writes null to the atom and wipes the
  // persisted folder before restore can read it back.
  useEffect(() => {
    if (activeFolder == null && !folderRestoredRef.current) return;
    setActiveFolderId(activeFolder?.id ?? null);
  }, [activeFolder?.id, setActiveFolderId]);

  // Keep activeFolder in sync with tree data after loadChildren completes.
  // spliceChildren() creates new node objects, so activeFolder becomes stale
  // (children === undefined) until we re-resolve it from the updated data.
  useEffect(() => {
    if (!activeFolder) return;
    const fresh = findNodeById(data, activeFolder.id);
    if (fresh && fresh !== activeFolder) {
      setActiveFolder(fresh);
    }
  }, [data, activeFolder]);

  // One-shot active-folder restore. Snaps the persisted `activeFolderId`
  // once the slot has hydrated AND the tree has loaded data. Resolved
  // node + ancestor expansion happens here so the tree opens to where
  // the user left off. Guarded by `folderRestoredRef` so it never
  // re-fires after the first successful resolve (otherwise selecting a
  // different folder and reloading the tree would yank the user back).
  useEffect(() => {
    if (folderRestoredRef.current || !hydrated || data.length === 0) return;
    if (!activeFolderId) {
      folderRestoredRef.current = true;
      return;
    }
    const node = findNodeById(data, activeFolderId);
    if (node && node.type === "folder") {
      setActiveFolder(node);
      setFolderSelected([node.id]);
      loadChildren(node.id);
      const ancestors = getAncestorPath(data, node.id);
      setExpanded(prev => [...new Set([...prev, ...ancestors])]);
      folderRestoredRef.current = true;
    }
    // Don't flip the guard if the node isn't in the tree yet — wait
    // for the next data update (e.g. ancestor folder children loading).
  }, [hydrated, data, activeFolderId, loadChildren, setExpanded, setFolderSelected]);

  // Navigate to favourite handler
  const handleNavigateToFavourite = useCallback((item: FavouriteItem) => {
    const node = findNodeById(data, item.id);
    if (!node) return;
    const ancestors = getAncestorPath(data, item.id);
    setExpanded(prev => [...new Set([...prev, ...ancestors])]);
    if (item.type === "folder") {
      setActiveFolder(node);
      setFolderSelected([node.id]);
      loadChildren(node.id);
    } else {
      const parentPath = item.id.substring(0, item.id.lastIndexOf("/"));
      const parentNode = findNodeById(data, parentPath);
      if (parentNode) {
        setActiveFolder(parentNode);
        setFolderSelected([parentNode.id]);
        loadChildren(parentNode.id);
      }
      setTableSelected([item.id]);
    }
  }, [data, loadChildren]);

  // Recursive search: the sidebar matches names in the whole tree; the table
  // header matches names and file contents below the shown folder.
  const searchTree = useCallback(async (query: string, signal: AbortSignal): Promise<FileNode[]> => {
    const found = await adapter.searchEntries({ path: rootPath, basePath: rootPath, query });
    return signal.aborted ? [] : (found as FileNode[]);
  }, [adapter, rootPath]);
  const sidebarSearch = useAsyncSearch(sidebarQuery, searchTree, rootPath);
  // `searching` drives "Searching…" in the global footer: on while the newest
  // header search runs, off when it ends or a newer query / a cleared field aborts it.
  const [searching, setSearching] = useState(false);
  const searchSeq = useRef(0);
  // Names first, contents after: with a host that takes partial results (`emit`) the
  // name matches show at once and the slower content matches are added when they arrive.
  // An older host passes no `emit`, so it gets both in one call, as before.
  const searchFolder = useCallback(async (
    query: string,
    folderId: string | null,
    signal: AbortSignal,
    emit?: (partial: FileNode[]) => void,
  ): Promise<FileNode[]> => {
    const seq = ++searchSeq.current;
    const done = () => { if (seq === searchSeq.current) setSearching(false); };
    signal.addEventListener("abort", done, { once: true });
    setSearching(true);
    const path = folderId ?? rootPath;
    try {
      if (!emit) {
        const found = await adapter.searchEntries({ path, basePath: rootPath, query, content: true });
        return signal.aborted ? [] : (found as FileNode[]);
      }
      const names = (await adapter.searchEntries({ path, basePath: rootPath, query })) as FileNode[];
      if (signal.aborted) return [];
      emit(names);
      const contents = (await adapter.searchEntries({
        path, basePath: rootPath, query, content: true, names: false,
      })) as FileNode[];
      if (signal.aborted) return [];
      const seen = new Set(names.map((n) => n.id));
      return [...names, ...contents.filter((c) => !seen.has(c.id))];
    } finally {
      done();
    }
  }, [adapter, rootPath]);

  // Open a folder that may sit below folders the tree has not loaded yet:
  // load each ancestor in turn, expand them, then show the folder.
  const revealFolder = useCallback(async (folderId: string, name: string) => {
    const sep = rootPath.includes("\\") && !rootPath.includes("/") ? "\\" : "/";
    const parts = folderId.slice(rootPath.length).split(/[\\/]/).filter(Boolean);
    const chain: string[] = [];
    let current = rootPath;
    for (const part of parts) {
      current = current.endsWith(sep) ? current + part : current + sep + part;
      chain.push(current);
    }
    setExpanded(prev => [...new Set([...prev, ...chain.slice(0, -1)])]);
    for (const id of chain.slice(0, -1)) await loadChildren(id);
    setActiveFolder({ id: folderId, name, type: "folder" });
    setFolderSelected(folderId === rootPath ? [] : [folderId]);
    await loadChildren(folderId);
  }, [rootPath, loadChildren, setExpanded, setFolderSelected]);

  const handleSearchResultSelect = useCallback((node: FileNode) => {
    if (node.type === "folder") {
      void revealFolder(node.id, node.name);
      setTableSelected([]);
      return;
    }
    const cut = Math.max(node.id.lastIndexOf("/"), node.id.lastIndexOf("\\"));
    const parentId = cut > 0 ? node.id.slice(0, cut) : rootPath;
    if (parentId.length <= rootPath.length) {
      setActiveFolder(null);
      setFolderSelected([]);
    } else {
      const nameAt = Math.max(parentId.lastIndexOf("/"), parentId.lastIndexOf("\\")) + 1;
      void revealFolder(parentId, parentId.slice(nameAt));
    }
    setTableSelected([node.id]);
  }, [revealFolder, rootPath, setFolderSelected, setTableSelected]);

  // Refresh a parent folder helper
  const refreshParent = useCallback((childId: string) => {
    const parentPath = childId.substring(0, childId.lastIndexOf("/"));
    if (parentPath) reloadFolder(parentPath);
    else reloadFolder("");
  }, [reloadFolder]);

  // Resolve file URL for thumbnails
  // A framed page reads image files through its backend (readFileBase64) and shows blob URLs.
  const [blobUrls, setBlobUrls] = useState<Record<string, string>>({});
  const loadingUrls = useRef(new Set<string>());
  useEffect(() => () => {
    for (const url of Object.values(blobUrls)) URL.revokeObjectURL(url);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const resolveFileUrl = useCallback((node: FileNode) => {
    if (node.type !== "file" || !isImageFile(node.name)) return null;
    const known = blobUrls[node.id];
    if (known) return known;
    if (!loadingUrls.current.has(node.id)) {
      loadingUrls.current.add(node.id);
      adapter.readFileBase64({ path: node.id, basePath: rootPath }).then((b64) => {
        const bytes = Uint8Array.from(atob(String(b64)), (c) => c.charCodeAt(0));
        const url = URL.createObjectURL(new Blob([bytes], { type: imageMime(node.name) }));
        setBlobUrls((prev) => ({ ...prev, [node.id]: url }));
      }).catch(() => {});
    }
    return null;
  }, [adapter, blobUrls, rootPath]);

  // Drop zone for Tauri native drops
  const dropTargetRef = useRef<string | null>(null);
  const [dragOverFolderId, setDragOverFolderId] = useState<string | null>(null);

  // ── Custom transfer handler (move for internal, copy for external) ──
  const customTransfer = useCallback(async (
    descriptor: TransferDescriptor,
    destDir: string,
    nativePaths: string[],
  ) => {
    setDragFileCount(0);
    // Clear folder highlight
    setDragOverFolderId(null);
    dropTargetRef.current = null;

    // Detect if this is an internal drag that useDropZone misidentified as a
    // native Finder drop (CEF delegates HTML5 drags to the OS, so Tauri may
    // see native paths even for in-app drags).  __rpDragPaths is only set by
    // FileTable during internal HTML5 drags.
    const globalDragPaths: string[] | undefined = (window as any).__rpDragPaths;
    const isInternalDrag = Array.isArray(globalDragPaths) && globalDragPaths.length > 0;

    // Internal move (drag within app — "cut" mode means move)
    if (descriptor.mode === "cut" && descriptor.sourceType === "local" && nativePaths.length === 0) {
      // Use the wider of descriptor items vs global drag paths
      let paths = descriptor.items.map((i: { id: string }) => i.id);
      if (isInternalDrag && globalDragPaths!.length > paths.length) {
        paths = globalDragPaths!;
      }
      paths = paths.filter((p: string) => p !== destDir);
      if (paths.length === 0) return;
      await moveFiles(adapter as unknown as FsAdapter, paths, destDir, rootPath);
      reloadFolder(destDir);
      const parentSet = new Set<string>();
      for (const p of paths) {
        const parent = p.substring(0, p.lastIndexOf("/"));
        if (parent) parentSet.add(parent);
      }
      for (const parent of parentSet) reloadFolder(parent);
      return;
    }

    // If useDropZone fabricated a "copy" descriptor from native paths but
    // this is actually an internal drag, convert to a move of ALL selected
    // paths instead of copying just the native subset.
    if (isInternalDrag && nativePaths.length > 0) {
      const paths = globalDragPaths!.filter(p => p !== destDir);
      if (paths.length === 0) return;
      await moveFiles(adapter as unknown as FsAdapter, paths, destDir, rootPath);
      reloadFolder(destDir);
      const parentSet = new Set<string>();
      for (const p of paths) {
        const parent = p.substring(0, p.lastIndexOf("/"));
        if (parent) parentSet.add(parent);
      }
      for (const parent of parentSet) reloadFolder(parent);
      return;
    }

    // Native Finder drops — copy files directly via the adapter
    if (nativePaths.length > 0) {
      await copyFiles(adapter as unknown as FsAdapter, nativePaths, destDir, rootPath);
      reloadFolder(destDir);
      return;
    }

    // Cross-source transfer (e.g. WP → local) — forward to host pipeline
    await executeTransfer({
      descriptor,
      destType: "local",
      destDir,
    });
    reloadFolder(destDir);
  }, [rootPath, reloadFolder, adapter]);

  // ── Finder drop zone ──
  const dropDestDir = activeFolder?.id ?? rootPath;
  useDropZone({
    destType: "local",
    destDir: dropDestDir,
    dropTargetRef,
    paneId: paneId ?? undefined,
    dropZoneRef: dropZoneRootRef,
    enabled: !!rootPath,
    customTransfer,
  });

  // ── Pane-aware external drag overlay ──
  // Uses HTML5 dragenter/dragleave on the root element for per-pane
  // overlay — no coordinate math.  Only shows for external drags
  // (Finder/browser), not internal cross-pane drags.
  const [isExternalDragOver, setIsExternalDragOver] = useState(false);
  const overlayEnterCountRef = useRef(0);
  const overlayHtml5ActiveRef = useRef(false);
  const overlayIsOverRef = useRef(false);

  useEffect(() => {
    const base = dropZoneRootRef.current;
    if (!rootPath || !base) return;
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
  }, [rootPath]);

  // External drops (Finder / Explorer) land on this frame through ctx.sdk.drops: the
  // overlay follows the HTML5 drag events above; the dropped files are copied into the
  // folder under the pointer, or the open folder.
  useEffect(() => {
    if (!rootPath) return;
    const el = dropZoneRootRef.current;
    const show = () => setIsExternalDragOver(overlayIsOverRef.current);
    el?.addEventListener("dragenter", show);
    el?.addEventListener("dragleave", show);
    const off = ctx.sdk.drops?.on(async (drop) => {
      setIsExternalDragOver(false);
      overlayEnterCountRef.current = 0;
      overlayIsOverRef.current = false;
      const destDir = dropTargetRef.current ?? dropDestDir ?? rootPath;
      try {
        const dropped = await ctx.sdk.localFiles?.claimDrop(drop.receiptId);
        const sources = [...(dropped?.files ?? []), ...(dropped?.directories ?? [])];
        if (sources.length > 0) await ctx.sdk.localFiles?.copyInto(sources, destDir);
      } catch (err) {
        console.error("Drop failed:", err);
      }
      reloadFolder(destDir);
    });
    return () => {
      el?.removeEventListener("dragenter", show);
      el?.removeEventListener("dragleave", show);
      off?.();
    };
  }, [ctx, rootPath, dropDestDir, reloadFolder]);

  // ── Drag out ──
  const handleDragOut = useCallback((paths: string[]) => {
    const store = getDefaultStore();
    const items: TransferItem[] = paths.map((p) => ({
      id: p,
      name: pathBasename(p, p),
      type: "file" as const,
    }));
    const desc: TransferDescriptor = {
      sourceType: "local",
      mode: "cut",
      items,
      timestamp: Date.now(),
    };
    store.set(navigatorClipboardAtom, desc);
    // Cross-bundle transport: bundles have separate jotai stores, so atom
    // writes aren't visible across bundles. A window global bridges the gap.
    (window as any).__rpTransferDescriptor = desc;
    // Mark as internal drag so useDropZone skips the full-page overlay
    store.set(dragSourcePaneAtom, paneId ?? "internal");

    // Show drag count badge for multi-file drags
    if (paths.length > 1) setDragFileCount(paths.length);

    // Clear on drag end
    document.addEventListener("dragend", () => {
      store.set(dragSourcePaneAtom, null);
      setDragFileCount(0);
    }, { once: true });
    copyFilesToClipboard(ctx, paths).catch(() => {});
  }, [paneId]);

  // ── Internal drag-drop (move within same resource) ──
  const handleTreeDrop = useCallback(async (targetFolderId: string, droppedPaths: string[]) => {
    setDragFileCount(0);
    // Clear the transfer descriptor immediately so useDropZone's Tauri native
    // event listener doesn't double-process the same drop.
    const store = getDefaultStore();
    store.set(navigatorClipboardAtom, null);
    (window as any).__rpTransferDescriptor = null;

    // Fallback: CEF may drop custom MIME types from dataTransfer, causing the
    // caller (TreeNode/FileNavigator) to pass fewer paths than were dragged.
    // FileTable sets window.__rpDragPaths with all dragged paths as a backup.
    let resolvedPaths = droppedPaths;
    const globalPaths: string[] | undefined = (window as any).__rpDragPaths;
    if (Array.isArray(globalPaths) && globalPaths.length > resolvedPaths.length) {
      resolvedPaths = globalPaths;
    }

    try {
      const dest = targetFolderId || rootPath;
      // Filter out the target folder itself to prevent moving a folder into itself
      const paths = resolvedPaths.filter(p => p !== dest);
      if (paths.length === 0) return;
      await moveFiles(adapter as unknown as FsAdapter, paths, dest, rootPath);
      reloadFolder(dest);
      // Reload source folders so moved items disappear
      const parentSet = new Set<string>();
      for (const p of paths) {
        const parent = p.substring(0, p.lastIndexOf("/"));
        if (parent) parentSet.add(parent);
      }
      for (const parent of parentSet) {
        reloadFolder(parent);
      }
    } catch (e) {
      console.error("Drop move failed:", e);
    }
  }, [rootPath, reloadFolder, adapter]);

  // Context menu
  const separator: ContextMenuItem = { label: "", separator: true, onAction: () => {} };

  const buildNodeMenuItems = useCallback(
    (node: FileNode): ContextMenuItem[] => {
      // Snapshot selection at context-menu-open time to avoid stale closures
      const selSnap = [...tableSelectedRef.current];
      // The menu acts on the whole selection when the clicked row is part of it.
      const targetIds = selSnap.includes(node.id) ? selSnap : [node.id];
      const isMulti = targetIds.length > 1;
      const targetNodes: FavouriteItem[] = targetIds.map(id => {
        if (id === node.id) return { id, name: node.name, type: node.type };
        const n = findNodeById(data, id);
        return { id, name: n?.name ?? pathBasename(id, id), type: (n?.type ?? "file") as "file" | "folder" };
      });
      const fileItems: ContextMenuItem[] = [];

      if (node.type === "folder") {
        fileItems.push(
          { label: "Open", icon: FolderOpen, onAction: () => { setActiveFolder(node); loadChildren(node.id); } },
          { label: "New File", icon: FilePlus, onAction: () => { setActiveFolder(node); setCreating({ parentId: node.id, type: "file" }); } },
          { label: "New Folder", icon: FolderPlus, onAction: () => { setActiveFolder(node); setCreating({ parentId: node.id, type: "folder" }); } },
          separator,
          { label: "Refresh", icon: RefreshCw, onAction: () => reloadFolder(node.id) },
        );
      }

      if (node.type === "file") {
        if (isCodeOrTextFile(node.name)) {
          fileItems.push(
            { label: "Open in Code Editor", icon: FileCode, onAction: () => openInCodeEditor(node) },
          );
        }
        fileItems.push(
          { label: "Open in Default App", icon: ExternalLink, onAction: () => openInDefaultApp(node) },
          separator,
        );
      }

      // Favourite toggle: "Remove" only when every target is already a favourite.
      if (targetIds.every(id => isFavourite(id))) {
        fileItems.push(
          { label: "Remove from Favourite", icon: StarOff, onAction: () => removeFavourites(targetIds) },
        );
      } else {
        fileItems.push(
          { label: "Save to Favourite", icon: Star, onAction: () => addFavourites(targetNodes) },
        );
      }
      fileItems.push(separator);

      if (!isMulti) {
        fileItems.push(
          { label: "Copy Path", icon: Copy, onAction: () => { void ctx.sdk.clipboard?.write(node.id); } },
        );
      }
      fileItems.push(
        {
          label: "Reveal in Finder", icon: ExternalLink,
          onAction: () => { ctx.sdk.localFiles?.reveal(isMulti ? targetIds : node.id).catch(() => {}); },
        },
        separator,
        {
          label: "Copy", icon: Copy, shortcut: "\u2318C",
          onAction: () => {
            const items = selSnap.includes(node.id) ? selSnap : [node.id];
            const entries = items.map(id => {
              const n = findNodeById(data, id);
              return { id, name: n?.name ?? pathBasename(id, id), type: (n?.type ?? "file") as "file" | "folder" };
            });
            copy(entries);
          },
        },
        {
          label: "Cut", icon: Scissors, shortcut: "\u2318X",
          onAction: () => {
            const items = selSnap.includes(node.id) ? selSnap : [node.id];
            const entries = items.map(id => {
              const n = findNodeById(data, id);
              return { id, name: n?.name ?? pathBasename(id, id), type: (n?.type ?? "file") as "file" | "folder" };
            });
            cut(entries, rootPath);
          },
        },
      );

      if (node.type === "folder") {
        fileItems.push({
          label: pasteLabel, icon: ClipboardPaste, shortcut: "\u2318V",
          disabled: !canPaste,
          onAction: async () => { await paste(node.id); reloadFolder(node.id); },
        });
      }

      fileItems.push(separator);
      if (!isMulti) {
        fileItems.push({ label: "Rename", icon: Pencil, onAction: () => setRenamingId(node.id) });
      }
      fileItems.push(
        {
          label: "Move to Trash", icon: Trash2, danger: true,
          onAction: async () => {
            const ids = selSnap.includes(node.id) ? selSnap : [node.id];
            const count = ids.length;
            const ok = await confirm({
              title: count > 1 ? `Move ${count} items to Trash?` : "Move to Trash",
              description: count > 1
                ? "These items will be moved to the Trash."
                : `Move "${node.name}" to the Trash?`,
              confirmLabel: "Move to Trash",
              variant: "danger",
            });
            if (!ok) return;
            const affectedParents = new Set<string>();
            for (const id of ids) {
              try {
                await trashEntry(adapter as unknown as FsAdapter, id, rootPath);
                const parentPath = id.substring(0, id.lastIndexOf("/"));
                affectedParents.add(parentPath || "");
              } catch (err) {
                console.error("Move to Trash failed:", err);
              }
            }
            for (const parent of affectedParents) {
              reloadFolder(parent);
            }
            setTableSelected([]);
          },
        },
      );

      return buildPaneMenu(dismiss, fileItems);
    },
    [loadChildren, reloadFolder, buildPaneMenu, dismiss, rootPath, tableSelected, data,
     refreshParent, copy, cut, paste, canPaste, pasteLabel, isFavourite, addFavourites, removeFavourites, confirm, openInCodeEditor, openInDefaultApp, ctx],
  );

  const handleContextMenu = useCallback((node: FileNode, e: React.MouseEvent) => {
    e.stopPropagation();
    setCtxMenu({ x: e.clientX, y: e.clientY, items: buildNodeMenuItems(node) });
  }, [buildNodeMenuItems]);

  const buildEmptyMenuItems = useCallback((): ContextMenuItem[] => {
    const targetFolder = activeFolder?.id ?? rootPath;
    const items: ContextMenuItem[] = [
      { label: "New File", icon: FilePlus, onAction: () => setCreating({ parentId: targetFolder, type: "file" }) },
      { label: "New Folder", icon: FolderPlus, onAction: () => setCreating({ parentId: targetFolder, type: "folder" }) },
      separator,
      { label: "Refresh", icon: RefreshCw, onAction: () => reloadFolder(targetFolder) },
      separator,
      {
        label: pasteLabel, icon: ClipboardPaste, shortcut: "\u2318V",
        disabled: !canPaste,
        onAction: async () => { await paste(targetFolder); reloadFolder(targetFolder); },
      },
    ];
    return buildPaneMenu(dismiss, items);
  }, [activeFolder, rootPath, buildPaneMenu, dismiss, reloadFolder, paste, canPaste, pasteLabel]);

  const handleEmptyContextMenu = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    setCtxMenu({ x: e.clientX, y: e.clientY, items: buildEmptyMenuItems() });
  }, [buildEmptyMenuItems]);

  // Create / rename handlers
  const handleCreate = useCallback(async (name: string, type: "file" | "folder") => {
    if (!creating) return;
    const fullPath = `${creating.parentId}/${name}`;
    try {
      if (type === "file") await createFile(adapter as unknown as FsAdapter, fullPath, rootPath);
      else await createFolder(adapter as unknown as FsAdapter, fullPath, rootPath);
      reloadFolder(creating.parentId);
    } catch (err) {
      console.error("Create failed:", err);
    }
    setCreating(null);
  }, [creating, rootPath, reloadFolder]);

  const handleRename = useCallback(async (id: string, newName: string) => {
    const parentPath = id.substring(0, id.lastIndexOf("/"));
    const newPath = `${parentPath}/${newName}`;
    try {
      await renameEntry(adapter as unknown as FsAdapter, id, newPath, rootPath);
      reloadFolder(parentPath);
    } catch (err) {
      console.error("Rename failed:", err);
    }
    setRenamingId(null);
  }, [rootPath, reloadFolder]);

  // ── Upload files ──
  const handleUploadFiles = useCallback(async () => {
    const picked = await ctx.sdk.dialog?.openFile({ multiple: true });
    const selected = Array.isArray(picked) ? picked : picked ? [picked] : [];
    if (selected.length === 0) return;
    const destDir = activeFolder?.id ?? rootPath;
    try {
      await ctx.sdk.localFiles?.copyInto(selected, destDir);
    } catch (e) {
      console.error("Upload files failed:", e);
    }
    reloadFolder(destDir);
  }, [activeFolder, rootPath, reloadFolder]);


  const handleRefreshNav = useCallback(() => {
    const folderId = activeFolder?.id ?? rootPath;
    reloadFolder(folderId);
    // When refreshing root, reset selection so we stay at root
    if (folderId === rootPath) {
      setActiveFolder(null);
      setFolderSelected([]);
    }
  }, [activeFolder?.id, rootPath, reloadFolder, setActiveFolder, setFolderSelected]);

  const sidebarModel = useMemo<SidebarModel>(() => buildLocalFolderSidebarModel({
    sidebarMode,
    sidebarQuery,
    search: {
      results: sidebarSearch.results,
      loading: sidebarSearch.loading,
      error: sidebarSearch.error,
    },
    rootPath,
    tree: data,
    folderSelected,
    expanded,
    loadingIds,
    activeFolderId: activeFolder?.id ?? null,
    favourites,
    missingFavouriteIds,
    favouriteSelection,
    renamingId,
  }), [
    sidebarMode, sidebarQuery, sidebarSearch.results, sidebarSearch.loading, sidebarSearch.error,
    rootPath, data, folderSelected, expanded, loadingIds, activeFolder?.id,
    favourites, missingFavouriteIds, favouriteSelection, renamingId,
  ]);

  const { hostSidebar } = useSidebarHost({
    ctx,
    model: sidebarModel,
    onAction: (action, host) => dispatchLocalFolderSidebarAction(action, {
      data,
      searchResults: sidebarSearch.results,
      favourites,
      missingFavouriteIds,
      handlers: {
        setSidebarMode,
        setSidebarQuery,
        handleRefreshNav,
        setFolderSelected,
        setActiveFolder,
        loadChildren,
        setExpanded,
        handleSearchResultSelect,
        setFavouriteSelection,
        handleNavigateToFavourite,
        removeFavourites,
        buildNodeMenuItems,
        buildEmptyMenuItems,
        handleRename,
        setRenamingId,
      },
      presentMenu: (token, items) => host.presentMenu(token, items),
    }),
  });

  // Counts, selection and search state go to the global footer (ctx.sdk.workspaces.setFooter).
  // The table's own footer stays only in grid view, where it carries the thumbnail size slider.
  useEffect(() => {
    if (!footerInfo) return;
    const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
    const parts: string[] = [];
    if (footerInfo.folderCount > 0) parts.push(plural(footerInfo.folderCount, "folder"));
    if (footerInfo.fileCount > 0) parts.push(plural(footerInfo.fileCount, "file"));
    const items: { text: string; tone?: "muted" }[] = [{ text: parts.join(", ") || "Empty" }];
    if (footerInfo.selectedCount > 0) items.push({ text: `${footerInfo.selectedCount} selected`, tone: "muted" });
    if (searching) items.push({ text: "Searching…", tone: "muted" });
    else if (footerInfo.isFiltered) items.push({ text: `${footerInfo.filteredCount} shown`, tone: "muted" });
    ctx.sdk.workspaces?.setFooter?.({ items })?.catch(() => {});
  }, [ctx, footerInfo, searching]);
  useEffect(() => () => { ctx.sdk.workspaces?.setFooter?.(null)?.catch(() => {}); }, [ctx]);

  return (
    <div ref={dropZoneRootRef} className="comp-local-folder-page flex h-full w-full min-h-0 relative">
      {isExternalDragOver && (
        <div className="absolute inset-0 z-50 pointer-events-none border-2 border-dashed border-primary bg-primary/10 rounded-lg flex items-center justify-center">
          <span className="px-4 py-2 rounded-md bg-background/90 shadow-sm">Drop files here</span>
        </div>
      )}
      {dragFileCount > 1 && (
        <div className="comp-local-folder-page__drag-badge absolute bottom-2 left-1/2 -translate-x-1/2 z-50 pointer-events-none flex items-center gap-1.5 px-3 py-1 rounded-full bg-primary text-primary-foreground shadow-lg">
          <span className="font-semibold">{dragFileCount}</span>
          <span className="opacity-80">files selected</span>
        </div>
      )}
      {!hostSidebar && (
        <FileNavigator
          data={data}
          foldersOnly
          selected={folderSelected}
          headerActions={
            <button
              onClick={handleRefreshNav}
              className="flex items-center justify-center w-6 h-6 rounded-md opacity-70 hover:opacity-100 hover:bg-foreground/[0.06]"
              title="Refresh"
              disabled={loadingIds.has(activeFolder?.id ?? rootPath)}
            >
              <RefreshCw size={14} className={loadingIds.has(activeFolder?.id ?? rootPath) ? "animate-spin" : ""} />
            </button>
          }
          onSelect={(ids, node) => {
            setFolderSelected(ids);
            setActiveFolder(node);
            loadChildren(node.id);
          }}
          expanded={expanded}
          onExpand={setExpanded}
          loadingIds={loadingIds}
          onContextMenu={handleContextMenu}
          onEmptyContextMenu={handleEmptyContextMenu}
          onDrop={handleTreeDrop}
          dropTargetRef={dropTargetRef}
          resizable
          width={navWidth}
          onResize={setNavWidth}
          collapsible
          collapsed={navCollapsed}
          onCollapsedChange={setNavCollapsed}
          lockFlyout={!!ctxMenu}
          fitParent
          sidebarModes
          favourites={favourites}
          onRemoveFavourite={removeFavourite}
          onRemoveFavourites={removeFavourites}
          onNavigateToFavourite={handleNavigateToFavourite}
          onSearch={searchTree}
          searchRootPath={rootPath}
          onSearchResultSelect={handleSearchResultSelect}
          missingFavouriteIds={missingFavouriteIds}
          renamingId={renamingId}
          onRename={handleRename}
          onRenameCancel={() => setRenamingId(null)}
        />
      )}
      <FileTable
        node={activeFolder}
        rootData={data}
        onSearch={searchFolder}
        scrollRef={tableScroll.scrollRef}
        viewportRetention={tableScroll}
        onNavigate={(node) => {
          if (node) {
            setActiveFolder(node);
            setFolderSelected([node.id]);
            loadChildren(node.id);
          } else {
            setActiveFolder(null);
            setFolderSelected([]);
          }
        }}
        selected={tableSelected}
        onSelect={(ids) => {
          setTableSelected(ids);
          if (ids.length === 1) {
            const node = findNodeById(data, ids[0]);
            if (node) {
              setSelectedFileInfo({
                id: node.id,
                name: node.name,
                type: node.type,
                size: node.size,
                modifiedAt: node.modifiedAt,
                ext: extOf(node.name),
                fileUrl: node.type === "file" && isImageFile(node.name) ? blobUrls[node.id] : undefined,
              });
            } else {
              setSelectedFileInfo(null);
            }
          } else {
            setSelectedFileInfo(null);
          }
        }}
        viewMode={viewMode}
        onViewModeChange={setViewMode}
        gridSize={gridSize}
        onGridSizeChange={setGridSize}
        resolveFileUrl={resolveFileUrl}
        onDoubleClick={handleDoubleClick}
        onContextMenu={handleContextMenu}
        onEmptyContextMenu={handleEmptyContextMenu}
        onDragOutStart={handleDragOut}
        onFolderDrop={handleTreeDrop}
        externalDragOverFolderId={dragOverFolderId}
        headerActions={
          <div className="flex items-center gap-0.5 shrink-0">
            <button
              onClick={() => setCreating({ parentId: activeFolder?.id ?? rootPath, type: "file" })}
              className="flex size-7 items-center justify-center rounded-md hover:bg-foreground/[0.06]"
              title="New File"
            >
              <FilePlus className="size-4" />
            </button>
            <button
              onClick={() => setCreating({ parentId: activeFolder?.id ?? rootPath, type: "folder" })}
              className="flex size-7 items-center justify-center rounded-md hover:bg-foreground/[0.06]"
              title="New Folder"
            >
              <FolderPlus className="size-4" />
            </button>
            <button
              onClick={handleUploadFiles}
              className="comp-localfolder-upload flex size-7 items-center justify-center rounded-md hover:bg-foreground/[0.06]"
              title="Upload Files"
            >
              <Upload className="size-4" />
            </button>
          </div>
        }
        preventDefaultDrag={false}
        multiSelect
        onFooterInfo={setFooterInfo}
        hideFooter={viewMode !== "grid"}
        creating={creating}
        onCreate={handleCreate}
        onCreateCancel={() => setCreating(null)}
        renamingId={renamingId}
        onRename={handleRename}
        onRenameCancel={() => setRenamingId(null)}
      />
      {ctxMenu && <ContextMenu state={ctxMenu} onClose={dismiss} />}
    </div>
  );
}
