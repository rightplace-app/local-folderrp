// Find the Code Applet Resource whose folder contains a Local Folder file, so
// "Open in Code Editor" opens the modern Code Applet tab instead of a Core
// editor route. The target Applet's tab path carries the file relative to its
// Resource root, as its own "Open in New Tab" does.

import type { AppletCtx } from "@rightplace/applet-sdk/v2";
import { trimTrailingSep } from "../host-stubs/path-utils.js";

export interface CodeEditorResourceCandidate {
  id: string;
  projectId?: string;
  rootPath: string;
}

export interface CodeEditorTarget {
  resourceId: string;
  relativeFile: string;
}

function isSafeRelative(rel: string): boolean {
  if (!rel || rel.startsWith("/") || /^[A-Za-z]:/.test(rel) || rel.includes("\0")) return false;
  return !rel.split("/").some((part) => part === ".." || part === ".");
}

/** `file` relative to `folder`, `/`-separated; null when it is not inside the folder. */
export function toCodeEditorRelativePath(folder: string, file: string): string | null {
  const base = trimTrailingSep(folder).replace(/\\/g, "/");
  const full = file.replace(/\\/g, "/");
  if (!base || !full.startsWith(`${base}/`)) return null;
  const rel = full.slice(base.length + 1);
  return isSafeRelative(rel) ? rel : null;
}

/** The matching Code Resource: deepest root wins, then the current project. */
export function pickCodeEditorTarget(
  filePath: string,
  projectId: string | undefined,
  resources: readonly CodeEditorResourceCandidate[],
): CodeEditorTarget | null {
  let best: { target: CodeEditorTarget; rootLength: number; sameProject: boolean } | null = null;
  for (const resource of resources) {
    const relativeFile = toCodeEditorRelativePath(resource.rootPath, filePath);
    if (!relativeFile) continue;
    const rootLength = trimTrailingSep(resource.rootPath).replace(/\\/g, "/").length;
    const sameProject = !!projectId && resource.projectId === projectId;
    if (
      !best
      || rootLength > best.rootLength
      || (rootLength === best.rootLength && sameProject && !best.sameProject)
    ) {
      best = { target: { resourceId: resource.id, relativeFile }, rootLength, sameProject };
    }
  }
  return best?.target ?? null;
}

export async function findCodeEditorTarget(
  ctx: Pick<AppletCtx, "projectId" | "sdk">,
  filePath: string,
): Promise<CodeEditorTarget | null> {
  const resources = ctx.sdk.resources;
  // The host resolves the matching folder without exposing another Resource's
  // config to this Applet (cross-Resource config reads are refused to pages).
  const find = resources?.findContainingFile;
  if (typeof find !== "function") return null;
  const match = await find.call(resources, {
    resourceType: "code_editor",
    path: filePath,
    ...(ctx.projectId ? { projectId: ctx.projectId } : {}),
  });
  if (!match?.resourceId || !isSafeRelative(match.relativePath)) return null;
  return { resourceId: match.resourceId, relativeFile: match.relativePath };
}

export function buildCodeAppletTabPath(resourceId: string, relativeFile: string, codeTab: string): string {
  return `/tab/resource/${resourceId}?codeTab=${encodeURIComponent(codeTab)}&file=${encodeURIComponent(relativeFile)}`;
}
