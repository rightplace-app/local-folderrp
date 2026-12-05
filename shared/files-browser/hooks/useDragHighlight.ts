import { useCallback } from "react";
import { useAtomValue, getDefaultStore } from "jotai";
import { dragSourcePaneAtom } from "@rightplace/applet-host-compat/host-stubs";

/**
 * Shared drag highlight state for navigator panes.
 *
 * - `isDropCandidate` — true when another pane is the drag source (show toned-down outline)
 * - `markDragSource()` — call in handleDragOut for HTML5 drags (auto-cleans on dragend)
 * - `markNativeDragSource()` — call in handleDragOut for native drags (startDrag);
 *    caller must call `clearDragSource()` when the native drag ends
 * - `clearDragSource()` — manually clear (also called by drop zone hooks)
 */
export function useDragHighlight(paneId: string | null) {
  const dragSource = useAtomValue(dragSourcePaneAtom);
  const isDropCandidate = dragSource != null && dragSource !== "external" && dragSource !== paneId;

  /** For HTML5 drags (local, FTP). Sets atom + auto-clears on dragend. */
  const markDragSource = useCallback(() => {
    const id = paneId ?? "bundle-internal";
    const store = getDefaultStore();
    store.set(dragSourcePaneAtom, id);
    document.addEventListener(
      "dragend",
      () => store.set(dragSourcePaneAtom, null),
      { once: true },
    );
  }, [paneId]);

  /**
   * For native drags (WP startDrag). Sets atom but does NOT register dragend,
   * because startDrag kills the HTML5 drag immediately (dragend fires too early).
   * Caller must clean up via startDrag().then(clearDragSource).
   */
  const markNativeDragSource = useCallback(() => {
    getDefaultStore().set(dragSourcePaneAtom, paneId ?? "bundle-internal");
  }, [paneId]);

  const clearDragSource = useCallback(() => {
    getDefaultStore().set(dragSourcePaneAtom, null);
  }, []);

  return { isDropCandidate, markDragSource, markNativeDragSource, clearDragSource };
}
