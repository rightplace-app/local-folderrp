// applets/local-folder/src/state/use-local-folder-applet-state.ts
//
// Per-resource defineAppletState slot — keyed
// `local-folder:doc:<resourceId>`. Cascade-deletes with the resource.
// Uses `flush()` on cleanup so StrictMode dev double-invoke can't
// permanently kill the persister.

import { useEffect, useRef, useState } from "react";
import {
  createAppletStore,
  createCtxStorage,
  defineAppletState,
  type AppletCtx,
  type AppletStateApi,
} from "@rightplace/applet-sdk/v2";

import {
  navigatorWidthAtom,
  navigatorCollapsedAtom,
  expandedFoldersAtom,
  folderSelectedAtom,
  activeFolderIdAtom,
  tableSelectedAtom,
  viewModeAtom,
  gridSizeAtom,
  fileTableScrollAtom,
} from "./atoms.js";

export interface UseLocalFolderAppletStateResult {
  state: AppletStateApi;
  /** False until the first `hydrate()` resolves. Components that snap
   *  persisted values once on mount (active folder restore, etc) gate
   *  on this so the initial-load doesn't race. */
  hydrated: boolean;
}

export function useLocalFolderAppletState(
  ctx: AppletCtx,
  /** `local-folder:doc:<resourceId>` */
  key: string,
): UseLocalFolderAppletStateResult {
  const stateRef = useRef<AppletStateApi | null>(null);
  if (stateRef.current == null) {
    const store = ctx.appletStore ?? createAppletStore();
    stateRef.current = defineAppletState({
      store,
      storage: createCtxStorage(ctx, { resourceId: ctx.resourceId ?? "" }),
      key,
      atoms: {
        navigatorWidth: navigatorWidthAtom,
        navigatorCollapsed: navigatorCollapsedAtom,
        expandedFolders: expandedFoldersAtom,
        folderSelected: folderSelectedAtom,
        activeFolderId: activeFolderIdAtom,
        tableSelected: tableSelectedAtom,
        viewMode: viewModeAtom,
        gridSize: gridSizeAtom,
        fileTableScroll: fileTableScrollAtom,
      },
      debounceMs: 5000,
    });
  }
  const state = stateRef.current;
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    let cancelled = false;
    state.hydrate().then(() => { if (!cancelled) setHydrated(true); });
    return () => {
      cancelled = true;
      // Cleanup may run for StrictMode dev double-invoke (not a real
      // unmount). `flush()` is safe; `dispose()` would kill the persister
      // permanently and break persistence after first remount.
      void state.flush();
    };
  }, [state]);

  return { state, hydrated };
}
