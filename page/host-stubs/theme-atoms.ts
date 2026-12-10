// Theme + navigation atoms forwarded from host bridge where available,
// with local stubs as fallbacks.  Terminal still resolves real CSS
// variables for colours; these atoms gate optional theming and shortcut
// overrides.
import { atom } from "jotai";

interface HostBridge { [key: string]: any }
const m_nav: HostBridge = (window as unknown as { __rp?: { hostBridge?: Record<string, any> } })
  .__rp?.hostBridge?.["stores/navigationAtoms"] ?? {};
const m_theme: HostBridge = (window as unknown as { __rp?: { hostBridge?: Record<string, any> } })
  .__rp?.hostBridge?.["stores/themeAtoms"] ?? {};

export interface Theme {
  id: string;
  name: string;
  mode: "dark" | "light";
  colors: Record<string, string>;
  isPreset: boolean;
  parentId?: string;
}

const DEFAULT_THEME: Theme = {
  id: "dark",
  name: "Dark",
  mode: "dark",
  colors: {},
  isPreset: true,
};

// activeThemeAtom + terminalThemingAtom ARE exposed via the host bridge
// ("stores/themeAtoms"). jotai is externalized as a host singleton, so the
// bridged atom instance reads the live host store — without this, the local
// `DEFAULT_THEME` stub (empty colors, fixed dark mode) makes consumers like
// RobinPath's buildRobinPathTheme fall back to hardcoded colors and ignore
// the user's real theme. disableClickThroughAtom isn't bridged yet.
export const activeThemeAtom = m_theme.activeThemeAtom ?? atom<Theme>(DEFAULT_THEME);
export const terminalThemingAtom = m_theme.terminalThemingAtom ?? atom<boolean>(false);
export const disableClickThroughAtom = atom<boolean>(false);

// These three ARE available via "stores/navigationAtoms" on the host bridge.
export const keybindingsAtom = m_nav.keybindingsAtom ?? atom<Map<string, string>>(new Map());
export const uiStoreReadyAtom = m_nav.uiStoreReadyAtom ?? atom<boolean>(true);
export const rightPanelOpenAtom = m_nav.rightPanelOpenAtom ?? atom<boolean>(false);
