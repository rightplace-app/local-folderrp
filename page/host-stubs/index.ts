// Centralized bundle-local shims for the host hooks/components/atoms
// every cp'd resource page reaches for. Applets opt-in via
// `import { ... } from "@shared/host-stubs"`. Per-applet `lib/`
// duplicates can be deleted once the rewires migrate.
//
// What's in here:
//   - Real implementations:
//       useResource (resource.get host hook + refetch on resource-updated)
//       useAppletViewState / useViewState (ctx.sdk.viewState wrapper)
//       useTabParams (ctx.resourceId)
//       useResourceSync (resource-updated event listener)
//       copyFilesToClipboard (clipboard.copyFiles host hook)
//       PaneFooterPortal (returns null — bundle has no pane-footer slot)
//       path-utils (pathBasename, pathDirname, pathJoin, ...)
//       resource-paths (resolveConfigFolderPath)
//       uiStore (in-memory Map-backed)
//       transfer / clipboard / file-selection atoms (bundle-scoped)
//
//   - Best-effort stubs (return safe defaults until SDK gains support):
//       useDropZone, useCommonPaneMenu, useNavigatorClipboard,
//       executeTransfer, getPreferredEditor, remoteOpenFile,
//       usePaneActions, usePaneId, useIsTabActive, useTabId, useTabProject

export { useResource, type ResourceRow } from "./use-resource.js";
export {
  useAppletViewState,
} from "./use-applet-view-state.js";
export { useViewState } from "./use-view-state.js";
export { useTabParams } from "./use-tab-params.js";
export { useResourceSync } from "./use-resource-sync.js";
export { useDropZone, type DropZoneApi, type DropState } from "./use-drop-zone.js";
export { useCommonPaneMenu } from "./use-common-pane-menu.js";
export {
  useNavigatorClipboard,
  navigatorClipboardAtom,
  type NavigatorClipboardEntry,
} from "./use-navigator-clipboard.js";
export {
  executeTransfer,
  type ExecuteTransferOpts,
  type TransferOutcome,
} from "./transfer-coordinator.js";
export {
  dragSourcePaneAtom,
  focusedPaneIdAtom,
  activeTransfersAtom,
  folderReloadSignalAtom,
  transferKey,
  type TransferItem,
  type TransferDescriptor,
} from "./transfer-atoms.js";
export { copyFilesToClipboard } from "./clipboard-files.js";
export {
  getPreferredEditor,
  remoteOpenFile,
  remoteCloseResource,
} from "./remote-open.js";
export {
  selectedFileInfoAtom,
  type SelectedFileInfo,
} from "./file-selection-atom.js";
export {
  usePaneActions,
  usePaneId,
  useIsTabActive,
  useTabId,
  useTabProject,
  usePaneTransparency,
  type TabProjectContext,
} from "./pane-stubs.js";
export {
  activeThemeAtom,
  terminalThemingAtom,
  keybindingsAtom,
  uiStoreReadyAtom,
  disableClickThroughAtom,
  rightPanelOpenAtom,
  type Theme,
} from "./theme-atoms.js";
export { usePlatform, type PlatformInfo } from "./use-platform.js";
export { activeTabAtom, metaPageContextAtom, layoutTreeAtom, focusedPaneAtom, workspacesAtom, activeWorkspaceIdAtom, useSelectWorkspace, type MetaPageContext, type WorkspaceSummary } from "./widget-atoms.js";
export { useNavigate } from "./use-navigate.js";
export { collectLeaves, isPane, type LayoutLeaf } from "./layout-helpers.js";
export { useModuleIcon } from "./use-module-icon.js";
export { useResizableSections, type ResizableSection } from "./use-resizable-sections.js";
// `uiStore` re-export removed — bundle applets now use
// `useAppletUiState` (or async helpers) from `@rightplace/applet-sdk/v2`,
// backed by `ctx.sdk.appletState` (DB-persisted). The legacy in-memory
// `ui-store-stub` is kept on disk only so `shared/email/emailAtoms.ts`'s
// `import { uiStore } from "@/lib/uiStore"` (resolved via tsconfig path)
// keeps compiling until slice 7 (emailStore/emailAtoms cross-bundle
// migration) lands.
export { PaneFooterPortal } from "./PaneFooterPortal.js";
export {
  pathBasename,
  pathDirname,
  pathJoin,
  pathSegments,
  pathSeparator,
  trimTrailingSep,
  displayPath,
} from "./path-utils.js";
export { resolveConfigFolderPath } from "./resource-paths.js";
export { openTab, type OpenTabOptions } from "./open-tab.js";
