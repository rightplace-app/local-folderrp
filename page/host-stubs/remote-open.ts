// Host bridge forwarding for the host's `getPreferredEditor`,
// `remoteOpenFile`, and `remoteCloseResource`.  Falls back to no-ops
// when the bridge key isn't available.

interface HostBridge { [key: string]: any }
const m: HostBridge = (window as unknown as { __rp?: { hostBridge?: Record<string, any> } })
  .__rp?.hostBridge?.["lib/remoteOpenService"] ?? {};

export const getPreferredEditor: () => Promise<string | null> =
  m.getPreferredEditor ?? (async () => null);

export const remoteOpenFile: (sourceType: string, resourceId: string, remotePath: string) => Promise<void> =
  m.remoteOpenFile ?? (async () => {});

export const remoteCloseResource: (resourceId: string) => void =
  m.remoteCloseResource ?? (() => {});
