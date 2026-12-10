// Opening another Applet's tab with a URL has no form in the in-app layout; the page opens
// files in the system's default app instead (ctx.sdk.localFiles.openPath).
export interface OpenTabOptions {
  url: string;
  title?: string;
  paneId?: string;
  type?: string;
}

export async function openTab(_opts: OpenTabOptions): Promise<void> {
  // Not available to a framed page.
}
