// Local Folder has no on-disk init step — `folder` resources are pure
// pointers (configJson.folderPath). No-op lifecycle keeps the SDK happy.

import type { AppletCtx } from "@rightplace/applet-sdk/v2";

export async function registerLifecycle(_ctx: AppletCtx): Promise<void> {
  // intentionally empty
}
