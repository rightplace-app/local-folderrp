// applets/local-folder/src/state/atoms.ts
//
// Module-scope jotai atoms persisted via `defineAppletState` (Pattern C).
// Per-resource doc snapshot keyed `local-folder:doc:<resourceId>` —
// remembers the navigator layout, view mode, expanded folder tree, AND
// the **current folder location** (`activeFolderId`) so the page reopens
// to where the user left off. Cascade-deletes with the resource.

import { atom } from "jotai";
import type { FileTableViewMode } from "@rightplace/file-navigator";

// ── Layout ─────────────────────────────────────────────────────────
export const navigatorWidthAtom = atom<number>(220);
export const navigatorCollapsedAtom = atom<boolean>(false);

// ── Tree state ────────────────────────────────────────────────────
export const expandedFoldersAtom = atom<string[]>([]);
export const folderSelectedAtom = atom<string[]>([]);
/** ID (absolute path) of the folder currently shown in the right pane.
 *  Null means "show the root". This is the bit users notice most when
 *  it doesn't restore — they navigate three folders deep, switch tabs,
 *  come back, and end up at the root. */
export const activeFolderIdAtom = atom<string | null>(null);

// ── Right-pane (file table) ───────────────────────────────────────
export const tableSelectedAtom = atom<string[]>([]);
export const viewModeAtom = atom<FileTableViewMode>("table");
export const gridSizeAtom = atom<number>(80);
export const fileTableScrollAtom = atom<{ key: string; top: number } | null>(null);
