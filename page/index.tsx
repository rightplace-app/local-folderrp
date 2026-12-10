// Local Folder bundle entry. Mirrors the canvas / docs port pattern —
// every host call routes through `applet.json::hooks.fromHost[]` and
// `ctx.methods.<verb>` to `apps/rightplace-core/src-tauri/src/hooks/fs.rs`.
//
// Phase 1 scaffold: published:false so the host registration in
// builtinRegistrations.ts still drives the resource UI. Once the page
// rewire (Phase 1 finishing pass) lands, flip published:true and delete
// the host registration block.

import { createElement, Suspense } from "react";
import { defineApplet, useAppletData, type AppletCtx } from "@rightplace/applet-sdk/v2";

import App from "./App.js";
import { registerLifecycle } from "./lifecycle.js";
import { LocalFolderListingCache } from "./listing-cache.js";

const APPLET_ID = "@rightplace/local-folder";
const BUNDLE_ID = "rightplace-core-applets";

export const LOCAL_FOLDER_APPLET_ID = APPLET_ID;

function CachedLocalFolder({ ctx }: { ctx: AppletCtx }) {
  const listingCache = useAppletData<LocalFolderListingCache>();
  return createElement(App, { ctx, listingCache });
}

export const mount = defineApplet({
  id: APPLET_ID,
  bundleId: BUNDLE_ID,
  methods: [],
  entities: [],
  events: [],
  resourceTypes: ["folder"],
  lifecycle: registerLifecycle,
  dataCache: {
    mode: "resource",
    load: async ({ appletCtx, resourceId }) => {
      const cache = new LocalFolderListingCache();
      if (resourceId) {
        // Keep the subscription with the host's resource cache, including
        // periods between mounts. Older hosts still support manual Refresh.
        await cache.trackResourceChanges(appletCtx.sdk.events, resourceId).catch(() => {});
      }
      return cache;
    },
    onEvict: (cache) => cache.dispose(),
  },
  render: ({ ctx, tabPath }) => {
    if (tabPath === "settings") return null;
    if (!ctx.sdk.dataCache) return createElement(App, { ctx });
    return createElement(Suspense, { fallback: null }, createElement(CachedLocalFolder, { ctx }));
  },
}).mount;
export { default as WidgetPanel } from "./components/WidgetPanel.js";
