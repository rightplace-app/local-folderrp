// Re-export `useAppletViewState` under the host's `useViewState` name so
// cp'd page imports rewire by changing the import path only.
//
// Host signature:  useViewState<T>(scope, defaultValue)
// Bundle signature: useAppletViewState(ctx, scope, defaultValue)
//
// Applets pass `ctx` at the call site when migrating.

export { useAppletViewState as useViewState } from "./use-applet-view-state.js";
