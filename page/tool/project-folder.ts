// The Resource that stands for a project's own folder, so the "File & Media Explorer" tool can open it.

import type { AppletCtx } from "@rightplace/applet-sdk/v2";

const clean = (path: string): string => path.replace(/\\/g, "/").replace(/\/+$/, "");

/** Whether a Resource's `rootPath` (absolute, or relative to the project folder) is that folder itself. */
export function isProjectFolder(projectFolder: string, rootPath: string): boolean {
  if (!projectFolder || !rootPath) return false;
  const root = clean(rootPath);
  if (root === "" || root === ".") return !/^[\\/]/.test(rootPath);
  return root === clean(projectFolder);
}

export interface ToolProject {
  name: string;
  folderPath: string;
  /** The project's Local Folder of that very folder, when it has one. */
  resourceId: string | null;
}

export async function findProjectFolder(ctx: Pick<AppletCtx, "projectId" | "sdk">): Promise<ToolProject> {
  const projects = await ctx.sdk.projects?.list();
  const project = projects?.find((one) => one.id === ctx.projectId);
  if (!project) throw new Error("This project could not be read.");
  const rows = (await ctx.sdk.resources?.list(project.id)) ?? [];
  for (const row of rows) {
    if (row.type !== "folder") continue;
    const config = await ctx.sdk.resource?.getConfig<{ rootPath?: unknown }>(row.id).catch(() => null);
    if (typeof config?.rootPath === "string" && isProjectFolder(project.folderPath, config.rootPath)) {
      return { name: project.name, folderPath: project.folderPath, resourceId: row.id };
    }
  }
  return { name: project.name, folderPath: project.folderPath, resourceId: null };
}
