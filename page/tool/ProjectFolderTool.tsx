// The "File & Media Explorer" tool. A tool has no Resource: the folder a person chooses or drops here is
// open in this tab only, and nothing is added to the project. Where the project has a Local Folder of its
// own folder, the tab becomes that one.

import { useEffect, useState } from "react";
import type { AppletCtx } from "@rightplace/applet-sdk/v2";

import { LocalFolderListingCache } from "../listing-cache.js";
import { ChooseFolder, useToolFolder } from "./ChooseFolder.js";
import { findProjectFolder } from "./project-folder.js";

export default function ProjectFolderTool({ ctx, browse }: {
  ctx: AppletCtx;
  browse(folder: string, cache: LocalFolderListingCache): React.ReactNode;
}) {
  const { folder, error, choose } = useToolFolder(ctx, "folder-root");
  const [cache] = useState(() => new LocalFolderListingCache());
  const [looked, setLooked] = useState(false);
  const none = folder === null;

  useEffect(() => {
    if (!none || looked) return;
    let live = true;
    void findProjectFolder(ctx)
      .then(async ({ resourceId }) => {
        if (!live || !resourceId) return false;
        await ctx.sdk.workspaces?.openResource?.({ resourceId, replaceTool: true });
        return true;
      })
      // The project cannot be read: the person still chooses a folder.
      .catch((failed) => { console.warn("[local-folder] the project's own folder:", failed); return false; })
      .then((opened) => { if (live && !opened) setLooked(true); });
    return () => { live = false; };
  }, [ctx, looked, none]);

  useEffect(() => {
    if (folder) void (ctx.sdk as { workspaces?: { updateTab?: (patch: { title: string }) => unknown } }).workspaces?.updateTab?.({ title: folder.name });
  }, [ctx, folder]);

  if (folder) return <>{browse(folder.path, cache)}</>;
  if (!none || !looked) return <p className="comp-local-folder-tool__wait p-4 opacity-70">Opening…</p>;
  return (
    <ChooseFolder ctx={ctx} title="Open a folder" note="Choose a folder on this computer, or drop one here. It opens in this tab only and is not added to the project." error={error} onChoose={choose} />
  );
}
