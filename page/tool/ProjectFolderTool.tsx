// The "File & Media Explorer" tool: the project folder's Local Folder. A tool has no Resource, so the
// tool tab becomes that Resource's tab; without one, the person chooses the folder once in the
// "Save as resource" window.

import { useCallback, useEffect, useState } from "react";
import type { AppletCtx } from "@rightplace/applet-sdk/v2";
import { Button } from "@rightplace/ui";
import { FolderOpen } from "lucide-react";

import { findProjectFolder, type ToolProject } from "./project-folder.js";

export default function ProjectFolderTool({ ctx }: { ctx: AppletCtx }) {
  const [project, setProject] = useState<ToolProject | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const found = await findProjectFolder(ctx);
      setProject(found);
      if (found.resourceId) {
        await ctx.sdk.workspaces?.openResource?.({ resourceId: found.resourceId, replaceTool: true });
      }
    } catch (failed) {
      setError(failed instanceof Error ? failed.message : String(failed));
    }
  }, [ctx]);
  useEffect(() => { void load(); }, [load]);

  const choose = () => {
    setError(null);
    ctx.sdk.workspaces?.saveAsResource?.().catch((failed) => setError(failed instanceof Error ? failed.message : String(failed)));
  };

  return (
    <div className="comp-local-folder-tool flex h-full w-full flex-col items-center justify-center gap-3 bg-background p-6 text-center">
      {!project && !error && <p className="comp-local-folder-tool__wait opacity-70">Opening the project folder…</p>}
      {project && !project.resourceId && (
        <>
          <FolderOpen className="comp-local-folder-tool__icon size-8 opacity-70" aria-hidden />
          <h2 className="comp-local-folder-tool__title text-lg font-medium">Open the folder of {project.name}</h2>
          <p className="comp-local-folder-tool__path max-w-full break-all opacity-70">{project.folderPath}</p>
          <p className="comp-local-folder-tool__note max-w-md opacity-70">
            Choose this folder once. It is added to the project as a Local Folder, and this tool opens it from then on.
          </p>
          <Button className="comp-local-folder-tool__choose" onClick={choose}>Choose folder</Button>
        </>
      )}
      {project?.resourceId && !error && <p className="comp-local-folder-tool__wait opacity-70">Opening {project.name}…</p>}
      {error && (
        <>
          <p role="alert" className="comp-local-folder-tool__error text-destructive">{error}</p>
          <Button variant="outline" className="comp-local-folder-tool__retry" onClick={() => void load()}>Try again</Button>
        </>
      )}
    </div>
  );
}
