import { useMemo } from "react";
import { appletOpenedAs, type AppletCtx } from "@rightplace/applet-sdk/v2";

import LocalFolderPage from "./files-browser/LocalFolderPage.js";
import { createLocalFolderDataSource } from "./adapter/index.js";
import { useLocalFolderAppletState } from "./state/use-local-folder-applet-state.js";
import { LocalFolderListingCache } from "./listing-cache.js";
import ProjectFolderTool from "./tool/ProjectFolderTool.js";

interface Props {
  ctx: AppletCtx;
  listingCache?: LocalFolderListingCache;
}

// The folder browser (page/files-browser/LocalFolderPage.tsx) with its adapter over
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
export default function App(props: Props) {
  // As a project tool there is no Resource: the person opens a folder for this tab.
  if ((props.ctx.openedAs ?? appletOpenedAs(props.ctx.resourceId)) === "tool") {
    return <ProjectFolderTool ctx={props.ctx} browse={(folder, cache) => <FolderView key={folder} ctx={props.ctx} listingCache={cache} folder={folder} />} />;
  }
  return <FolderView {...props} />;
}

/** `folder`: the one open in a tool tab. Without it, the Resource's. */
function FolderView({ ctx, listingCache, folder }: Props & { folder?: string }) {
  const adapter = useMemo(() => createLocalFolderDataSource(ctx), [ctx]);
  const cache = useMemo(() => listingCache ?? new LocalFolderListingCache(), [listingCache]);
  const sessionId = ctx.resourceId ?? "local-folder";
  const { state, hydrated } = useLocalFolderAppletState(
    ctx,
    `local-folder:doc:${sessionId}`,
  );
  return (
    <state.Provider>
      <LocalFolderPage ctx={ctx} adapter={adapter} hydrated={hydrated} listingCache={cache} folder={folder} />
    </state.Provider>
  );
}
