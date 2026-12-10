// Host bridge forwarding for `useNavigatorClipboard`. Trusted applets
// share the host's jotai store, so the host clipboard atom works across
// panes.

interface HostBridge { [key: string]: any }
const m: HostBridge = (window as unknown as { __rp?: { hostBridge?: Record<string, any> } }).__rp?.hostBridge?.["hooks/useNavigatorClipboard"] ?? {};

export type NavigatorType = "local" | "ftp" | "remote";
export type NavigatorClipboardEntry = any;

// Re-export the navigatorClipboardAtom from transfer-atoms (where the
// host bridge atom canonically lives) so all code shares one reference.
export { navigatorClipboardAtom } from "./transfer-atoms.js";

export const useNavigatorClipboard: (opts: any) => any =
  m.useNavigatorClipboard ?? (() => ({
    copy: () => {},
    cut: () => {},
    paste: async () => {},
    canPaste: false,
    pasteLabel: "Paste",
    descriptor: null,
  }));
