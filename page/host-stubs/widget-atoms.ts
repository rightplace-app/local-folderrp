// Bundle shims for navigation / tab / project atoms the cp'd widget
// panels read.  Forwarded from the host bridge so the bundle shares
// the host's live atom values (active tab, layout tree, workspaces, etc.).
// Falls back to local stubs when the bridge key isn't available yet.
import { atom } from "jotai";

interface HostBridge { [key: string]: any }
const m_tabs: HostBridge = (window as unknown as { __rp?: { hostBridge?: Record<string, any> } })
  .__rp?.hostBridge?.["stores/tabAtoms"] ?? {};
const m_nav: HostBridge = (window as unknown as { __rp?: { hostBridge?: Record<string, any> } })
  .__rp?.hostBridge?.["stores/navigationAtoms"] ?? {};
const m_workspace: HostBridge = (window as unknown as { __rp?: { hostBridge?: Record<string, any> } })
  .__rp?.hostBridge?.["stores/workspaceAtoms"] ?? (window as unknown as { __rp?: { hostBridge?: Record<string, any> } }).__rp?.hostBridge?.["stores/placeAtoms"] ?? {};

interface ActiveTab {
  id: string | null;
  type?: string;
  resourceId?: string;
  url?: string;
  title?: string;
}

export const activeTabAtom = m_tabs.activeTabAtom ?? atom<ActiveTab | null>(null);

export interface MetaPageContext {
  projectId?: string;
  resourceId?: string;
  path?: string;
}

export const metaPageContextAtom = m_nav.metaPageContextAtom ?? atom<MetaPageContext | null>(null);

export const layoutTreeAtom = m_workspace.layoutTreeAtom ?? atom<unknown>(null);
export const focusedPaneAtom = m_workspace.focusedPaneAtom ?? atom<unknown>(null);
export const workspacesAtom = m_workspace.workspacesAtom ?? m_workspace.placesAtom ?? atom<unknown[]>([]);
export const activeWorkspaceIdAtom = m_workspace.activeWorkspaceIdAtom ?? m_workspace.activePlaceIdAtom ?? atom<string | null>(null);

export interface WorkspaceSummary {
  id: string;
  name: string;
}

// useSelectWorkspace is a React hook — cannot forward from host bridge
// because it may depend on host-only contexts (Router, etc.).
export function useSelectWorkspace(): (workspaceId: string) => void {
  return () => {};
}
