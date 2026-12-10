import type { AppletCtx } from "@rightplace/applet-sdk/v2";

/** Put files on the system clipboard (ctx.sdk.localFiles, scope fs:local:read). */
export async function copyFilesToClipboard(ctx: AppletCtx, paths: string[]): Promise<void> {
  if (!ctx.sdk.localFiles) throw new Error("Copying files is not available");
  await ctx.sdk.localFiles.copyToClipboard(paths);
}
