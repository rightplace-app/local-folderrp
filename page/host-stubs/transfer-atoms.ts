// Host bridge forwarding for transfer/clipboard atoms. Trusted applets
// share the host's jotai store, so the host atoms coordinate drag-state
// across panes correctly.

import { atom } from "jotai";

interface HostBridge { [key: string]: any }
const m: HostBridge = (window as unknown as { __rp?: { hostBridge?: Record<string, any> } }).__rp?.hostBridge?.["stores/transferAtoms"] ?? {};

export type TransferItem = any;
export type TransferDescriptor = any;

export const dragSourcePaneAtom = m.dragSourcePaneAtom ?? atom<string | null>(null);
export const focusedPaneIdAtom = m.focusedPaneIdAtom ?? atom<string | null>(null);
export const activeTransfersAtom = m.activeTransfersAtom ?? atom(new Map<string, any[]>());
export const folderReloadSignalAtom = m.folderReloadSignalAtom ?? atom<number>(0);
export const navigatorClipboardAtom = m.navigatorClipboardAtom ?? atom<any>(null);

export function transferKey(...parts: (string | undefined)[]): string {
  if (m.transferKey) return m.transferKey(...parts);
  // Fall back to the host bridge's transferCoordinator module
  const tcM: HostBridge = (window as unknown as { __rp?: { hostBridge?: Record<string, any> } }).__rp?.hostBridge?.["lib/transferCoordinator"] ?? {};
  if (tcM.transferKey) return tcM.transferKey(...parts);
  return parts.filter(Boolean).join("::");
}
