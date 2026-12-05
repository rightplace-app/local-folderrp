import { useCallback } from "react";
import { getDefaultStore } from "jotai";
import { navigatorClipboardAtom, type TransferDescriptor } from "@rightplace/applet-host-compat/host-stubs";
import { pathBasename } from "@rightplace/applet-host-compat/host-stubs";

export function useFtpDragOut(
  resourceId: string,
  resourceName: string,
  onDragStart?: () => void,
): { handleDragOut: (paths: string[]) => void } {
  const handleDragOut = useCallback(
    (paths: string[]) => {
      const store = getDefaultStore();
      const items = paths.map((p) => ({
        id: p,
        name: pathBasename(p, p),
        type: "file" as const,
      }));
      const desc: TransferDescriptor = {
        sourceType: "ftp",
        mode: "copy",
        items,
        sourceResourceId: resourceId,
        sourceResourceName: resourceName,
        timestamp: Date.now(),
      };
      store.set(navigatorClipboardAtom, desc);
      // Cross-bundle transport: bundles have separate jotai stores, so atom
      // writes aren't visible to the host's useDropZone. Bridge via window global.
      (window as any).__rpTransferDescriptor = desc;
      onDragStart?.();

      // NOTE: We intentionally skip cmd_ftp_stage_for_drag here.
      // Staging at drag-start acquires the FTP session and conflicts with
      // the executeTransfer → downloadFromFtp pipeline that stages again
      // on drop, causing "FTP RETR failed: Invalid response".
      // The host's transferCoordinator handles staging on drop instead.
    },
    [resourceId, resourceName, onDragStart],
  );

  return { handleDragOut };
}
