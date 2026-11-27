// Local Folder bundle entry. Mirrors the canvas / docs port pattern —
// every host call routes through `applet.json::hooks.fromHost[]` and
// `ctx.methods.<verb>` to `apps/rightplace-core/src-tauri/src/hooks/fs.rs`.
//
// Phase 1 scaffold: published:false so the host registration in
// builtinRegistrations.ts still drives the resource UI. Once the page
// rewire (Phase 1 finishing pass) lands, flip published:true and delete
// the host registration block.

import { createElement } from "react";
import { defineApplet } from "@rightplace/applet-sdk/v2";

import App from "./App.js";
import { registerLifecycle } from "./lifecycle.js";

const APPLET_ID = "@rightplace/local-folder";
const BUNDLE_ID = "rightplace-core-applets";

export const LOCAL_FOLDER_APPLET_ID = APPLET_ID;

export const mount = defineApplet({
  id: APPLET_ID,
  bundleId: BUNDLE_ID,
  methods: [],
  entities: [],
  events: [],
  resourceTypes: ["folder"],
  lifecycle: registerLifecycle,
  render: ({ ctx }) => createElement(App, { ctx }),
}).mount;
export { default as WidgetPanel } from "./components/WidgetPanel.js";
