import { createHostMethodAdapter, type AppletCtx } from "@rightplace/applet-sdk/v2";
import type { LocalFolderDataSource } from "./types.js";

export type { LocalFolderDataSource } from "./types.js";

// Method-on-adapter → full hook name in applet.json::hooks.fromHost[].
// The shared factory uses bracket access on `ctx.methods` so two namespaces
// (e.g. `fs.copyFiles` vs `clipboard.copyFiles`) can coexist without the
// SDK proxy's verb-collision detection misfiring.
export function createLocalFolderDataSource(ctx: AppletCtx): LocalFolderDataSource {
  return createHostMethodAdapter(ctx, {
    listEntries: "@rightplace/local-folder.listEntries",
    searchEntries: "@rightplace/local-folder.searchEntries",
    readFile: "@rightplace/local-folder.readFile",
    readFileBase64: "@rightplace/local-folder.readFileBase64",
    stat: "@rightplace/local-folder.stat",
    writeFile: "@rightplace/local-folder.writeFile",
    writeBinary: "@rightplace/local-folder.writeBinary",
    writeFileBase64: "@rightplace/local-folder.writeFileBase64",
    createFile: "@rightplace/local-folder.createFile",
    createFolder: "@rightplace/local-folder.createFolder",
    delete: "@rightplace/local-folder.delete",
    trash: "@rightplace/local-folder.trash",
    rename: "@rightplace/local-folder.rename",
    copyFiles: "@rightplace/local-folder.copyFiles",
    moveFiles: "@rightplace/local-folder.moveFiles",
    gitIgnoredPaths: "@rightplace/local-folder.gitIgnoredPaths",
    notifyContentChanged: "@rightplace/local-folder.resourceContentChanged",
    updateResource: "@rightplace/local-folder.updateResource",
  }) as unknown as LocalFolderDataSource;
}
