// Local Folder: one page drawn two ways by ctx.tabPath (in-app layout): the folder browser,
// and the Files side panel ("panel/files-widget") that shows the file the page selected.

import { createElement } from "react";
import { defineApplet, type AppletCtx } from "@rightplace/applet-sdk/v2";

import App from "./App.js";
import FilesPanel from "./components/FilesPanel.js";
import { createLocalFolderDataSource } from "./adapter/index.js";
import { setFrameCtx } from "./host-stubs/frame-ctx.js";

const APPLET_ID = "@rightplace/local-folder";

export const LOCAL_FOLDER_APPLET_ID = APPLET_ID;

export const mount = defineApplet({
  id: APPLET_ID,
  bundleId: APPLET_ID,
  resourceTypes: ["folder"],
  render: ({ ctx, tabPath }) => {
    setFrameCtx(ctx as AppletCtx);
    if (tabPath === "settings") return null;
    if (tabPath === "panel/files-widget") {
      return createElement(FilesPanel, { ctx, adapter: createLocalFolderDataSource(ctx) });
    }
    return createElement(App, { ctx });
  },
}).mount;
