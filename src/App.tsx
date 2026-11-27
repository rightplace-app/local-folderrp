import { useMemo } from "react";
import type { AppletCtx } from "@rightplace/applet-sdk/v2";

import LocalFolderPage from "@shared/files-browser/LocalFolderPage.js";
import { createLocalFolderDataSource } from "./adapter/index.js";
import { useLocalFolderAppletState } from "./state/use-local-folder-applet-state.js";

interface Props {
  ctx: AppletCtx;
}

// Phase 1 rewire — wires the rewired LocalFolderPage (in
// shared/files-browser/) through the adapter constructed from
// ctx.methods.fs.* + notify.resourceContentChanged. Several feature
// branches inside the page no-op until SDK gaps close
// (custom AddForm, system.openWith, native drag-drop):
//   - cross-applet pane navigation (Open in Editor / Image Editor)
//   - external-editor preference resolution
//   - native Tauri drag-drop position tracking
//   - favourites persistence (no `resource.update` host hook yet)
// All other features (browse, create, rename, move, delete, copy,
// PDF preview, OS-clipboard copy, view-state) work via the adapter.
//
// UI state (current folder, expanded tree, navigator width, view mode,
// etc) lives in `state/atoms.ts` and is mounted here as a per-resource
// `defineAppletState` slot. The page consumes atoms via plain jotai
// hooks (resolves to the scoped store via the wrapping Provider).
export default function App({ ctx }: Props) {
  // Settings tab mounts the applet with tabPath="settings" via the host's
  // MountedAppletDetailSectionFactory. Local-folder has no custom settings
  // UI, so render nothing — the host's ResourceSettingsSection handles it.
  if (ctx.tabPath === "settings") return null;

  const adapter = useMemo(() => createLocalFolderDataSource(ctx), [ctx]);
  const sessionId = ctx.resourceId ?? "local-folder";
  const { state, hydrated } = useLocalFolderAppletState(
    ctx,
    `local-folder:doc:${sessionId}`,
  );
  return (
    <state.Provider>
      <LocalFolderPage ctx={ctx} adapter={adapter} hydrated={hydrated} />
    </state.Provider>
  );
}
