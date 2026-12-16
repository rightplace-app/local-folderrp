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
  if (typeof resources?.listByType !== "function" || typeof resources.get !== "function") return null;
  const summaries = await resources.listByType("code_editor");
  const candidates: CodeEditorResourceCandidate[] = [];
  for (const summary of summaries) {
    try {
      const full = await resources.get(summary.id) as { configJson?: string; projectId?: string } | null;
      if (!full) continue;
      const config = JSON.parse(full.configJson ?? "{}") as { rootPath?: unknown };
      if (typeof config.rootPath !== "string" || !config.rootPath) continue;
      candidates.push({
        id: summary.id,
        projectId: summary.projectId ?? full.projectId,
        rootPath: config.rootPath,
      });
    } catch {
      /* skip unreadable resource */
    }
  }
  return pickCodeEditorTarget(filePath, ctx.projectId, candidates);
}

export function buildCodeAppletTabPath(resourceId: string, relativeFile: string, codeTab: string): string {
  return `/tab/resource/${resourceId}?codeTab=${encodeURIComponent(codeTab)}&file=${encodeURIComponent(relativeFile)}`;
}
