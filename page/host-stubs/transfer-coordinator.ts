// Host bridge forwarding for `executeTransfer` and related helpers.
// The host's transferCoordinator orchestrates copy/move with progress +
// cancellation across panes.

interface HostBridge { [key: string]: any }
const m: HostBridge = (window as unknown as { __rp?: { hostBridge?: Record<string, any> } }).__rp?.hostBridge?.["lib/transferCoordinator"] ?? {};

export type ExecuteTransferOpts = any;
export type TransferOutcome = any;

export const executeTransfer: (opts: ExecuteTransferOpts) => Promise<TransferOutcome> =
  m.executeTransfer ?? (async () => ({ ok: false, error: "host bridge unavailable" }));

export const transferKey: (...parts: (string | undefined)[]) => string =
  m.transferKey ?? ((...parts: (string | undefined)[]) => parts.filter(Boolean).join("::"));
