// Host bridge forwarding for the host's `useDropZone`. Trusted applets
// share the host's jotai store, so the host hook works correctly when
// called from bundle code.
//
// This is a thin pass-through to the host's useDropZone. The drop
// handling (executeTransfer) runs in the host. Pane-aware isDragOver
// filtering is handled directly by each component (LocalFolderPage,
// FilesPage, etc.) using their own onDragDropEvent + rect checks.

interface HostBridge { [key: string]: any }
const m: HostBridge = (window as unknown as { __rp?: { hostBridge?: Record<string, any> } }).__rp?.hostBridge?.["hooks/useDropZone"] ?? {};

export type DropState = "idle" | "valid" | "invalid";

export interface DropZoneApi {
  isDragOver: boolean;
}

const hostUseDropZone: ((opts?: any) => DropZoneApi) | undefined = m.useDropZone;

export function useDropZone(opts: any = {}): DropZoneApi {
  return hostUseDropZone
    ? hostUseDropZone(opts)
    : { isDragOver: false };
}
