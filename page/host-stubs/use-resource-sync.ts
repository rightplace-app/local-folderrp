// Bundle-local clone of the host's `useResourceSync`. Listens to
// `resource-updated` Tauri events and dispatches by changeType. The host
// emits these via `cmd_notify_resource_content_changed` + every Rust-side
// resource mutation — bundles can subscribe directly via the Tauri event
// API since `@tauri-apps/api/event` is available in the bundle context.

import { useEffect, useMemo, useRef } from "react";
import { frameCtx } from "./frame-ctx.js";

export type ResourceChangeType = "meta" | "content" | "created" | "deleted";

interface UseResourceSyncHandlers {
  onMetaChange?: () => void;
  onContentChange?: () => void;
  onDelete?: () => void;
}

interface UseResourceSyncReturn {
  markLocalSave: () => void;
}

const SELF_SAVE_WINDOW_MS = 1500;

export function useResourceSync(
  resourceId: string | undefined,
  handlers: UseResourceSyncHandlers,
): UseResourceSyncReturn {
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  const selfSaveAtRef = useRef(0);

  useEffect(() => {
    if (!resourceId) return;
    let active = true;
    // `resource-updated` for this page's Resource (ctx.sdk.resourceEvents).
    const off = frameCtx()?.sdk.resourceEvents?.on((p) => {
      if (!active) return;
      const sinceSelfSave = Date.now() - selfSaveAtRef.current;
      if (sinceSelfSave < SELF_SAVE_WINDOW_MS) {
        selfSaveAtRef.current = 0;
        return;
      }
      const h = handlersRef.current;
      switch (p.changeType as ResourceChangeType | null) {
        case "meta":
          h.onMetaChange?.();
          break;
        case "content":
          h.onContentChange?.();
          break;
        case "deleted":
          h.onDelete?.();
          break;
        default:
          break;
      }
    });

    return () => {
      active = false;
      off?.();
    };
  }, [resourceId]);

  return useMemo(
    () => ({
      markLocalSave: () => {
        selfSaveAtRef.current = Date.now();
      },
    }),
    [],
  );
}
