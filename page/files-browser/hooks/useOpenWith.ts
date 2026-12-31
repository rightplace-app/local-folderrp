import { useCallback, useEffect, useMemo, useState } from "react";
import type { AppletCtx } from "@rightplace/applet-sdk/v2";
import type { FileNode } from "@rightplace/file-navigator";
import { useStatefulId } from "@rightplace/ui";

import { buildCodeAppletTabPath, findCodeEditorTarget } from "../code-editor-target.js";
import {
  CODE_APPLET, FILE_KINDS, fileSeed, kindOf, mayRun, openersFor, openersForFile, usualOpener,
  type FileKind, type FileTool, type Opener, type OpenerChoice, type OpenWithChoices, type SystemApp,
} from "../open-with.js";

interface FileToolsApi {
  /** Missing on a RightPlace that cannot tell which tools open a kind of file. */
  listFileTools?(input: { extension: string }): Promise<Array<{ appletId: string; label: string }>>;
}

interface AppsApi {
  /** Missing on a RightPlace that cannot open a file in a chosen app. */
  listApps?(): Promise<SystemApp[]>;
  openWith?(path: string, appName: string): Promise<void>;
}

/** Opens files the way the person chose, and keeps those choices (one set per account and computer). */
export function useOpenWith(ctx: AppletCtx, { resourceId, folder, say }: {
  resourceId: string | undefined;
  folder: string;
  /** Tells the person what happened instead of what was asked. */
  say: (message: string) => void;
}) {
  const [choices, setChoices] = useStatefulId<OpenWithChoices>("local-folder:prefs:open-with", {});
  const [tools, setTools] = useState<Partial<Record<FileKind, FileTool[]>> | null>(null);

  useEffect(() => {
    const list = (ctx.sdk.workspaces as FileToolsApi | undefined)?.listFileTools;
    if (typeof list !== "function") return;
    let live = true;
    const ask = async () => {
      const found = await Promise.all(FILE_KINDS.map(async ({ kind, extensions }) => {
        if (!extensions[0]) return [kind, []] as const;
        const answer = await list({ extension: extensions[0] });
        return [kind, answer.filter((tool) => tool.appletId !== "@rightplace/local-folder")] as const;
      }));
      if (live) setTools(Object.fromEntries(found));
    };
    const again = () => { void ask().catch((error) => console.warn("[local-folder] the tools for files could not be listed:", error)); };
    again();
    // An Applet can be installed or removed while this page is open.
    window.addEventListener("focus", again);
    return () => { live = false; window.removeEventListener("focus", again); };
  }, [ctx]);

  const [apps, setApps] = useState<SystemApp[] | null>(null);
  useEffect(() => {
    const files = ctx.sdk.localFiles as AppsApi | undefined;
    if (typeof files?.listApps !== "function" || typeof files.openWith !== "function") return;
    let live = true;
    const ask = () => { void files.listApps!().then((found) => { if (live) setApps(found); }, () => {}); };
    ask();
    // The person can switch an app off in Settings while this page is open.
    window.addEventListener("focus", ask);
    return () => { live = false; window.removeEventListener("focus", ask); };
  }, [ctx]);
  /** Tools that turned out not to be on this computer, until the page opens again. */
  const [missing, setMissing] = useState<string[]>([]);

  const openers = useMemo(
    () => Object.fromEntries(FILE_KINDS.map(({ kind }) => [
      kind, openersFor(kind, tools ? tools[kind] ?? [] : null, { apps: apps ?? [], missing }),
    ])) as Record<FileKind, OpenerChoice[]>,
    [apps, missing, tools],
  );

  const openInDefaultApp = useCallback((node: FileNode) => {
    ctx.sdk.localFiles?.openPath(node.id).catch(() => say(`${node.name} could not be opened in its default app.`));
  }, [ctx, say]);

  const openTool = useCallback(async (appletId: string, node: FileNode) => {
    if (!resourceId || typeof ctx.sdk.workspaces?.openAppletTool !== "function") throw new Error("no Applet tools here");
    await ctx.sdk.workspaces.openAppletTool({
      appletId,
      ...(ctx.projectId ? { projectId: ctx.projectId } : {}),
      seed: fileSeed(resourceId, folder, node),
    });
  }, [ctx, folder, resourceId]);

  /** `tried`: the tools that could not open this file, before the next way in the list is taken. */
  const openWith = useCallback(async (node: FileNode, opener: Opener, tried: readonly Opener[] = []): Promise<void> => {
    if (opener === "default-app") return openInDefaultApp(node);
    if (opener === "code") {
      try {
        const target = await findCodeEditorTarget(ctx, node.id);
        if (target && typeof ctx.sdk.workspaces?.openResource === "function") {
          await ctx.sdk.workspaces.openResource({
            resourceId: target.resourceId,
            appletId: "@rightplace/code",
            tabPath: buildCodeAppletTabPath(target.resourceId, target.relativeFile, crypto.randomUUID()),
          });
          return;
        }
      } catch (error) {
        console.error("[local-folder] Code could not open the file:", error);
      }
      // No Code Resource holds the folder: Code opens the one file, in a tab of its own (below).
    }
    if (opener.startsWith("app:")) {
      const name = opener.slice("app:".length);
      try {
        const files = ctx.sdk.localFiles as AppsApi | undefined;
        if (typeof files?.openWith !== "function") throw new Error("no other apps here");
        await files.openWith(node.id, name);
      } catch (error) {
        console.warn("[local-folder] the app could not be opened:", error);
        // RightPlace hands other apps files of the home folder only.
        say(String((error as { message?: unknown } | null)?.message ?? error).includes("file_path_not_allowed")
          ? `RightPlace opens files outside your home folder in no other app. ${node.name} was not opened.`
          : `${name} could not be opened.`);
      }
      return;
    }
    const appletId = opener === "code" ? CODE_APPLET : opener.slice("tool:".length);
    try {
      await openTool(appletId, node);
    } catch (error) {
      console.warn("[local-folder] the tool could not be opened:", error);
      setMissing((now) => [...new Set([...now, appletId])]);
      const ways = openers[kindOf(node.name)];
      const now = [...tried, opener];
      const next = openersForFile(node.id, ways)
        .find((entry) => !now.includes(entry.opener) && !(entry.opener === "default-app" && mayRun(node.name)));
      const label = ways.find((entry) => entry.opener === opener)?.label ?? "The tool";
      // Said after a double-click too: the file opens where the person did not expect it.
      say(`${label} cannot open files here.${next ? ` ${node.name} opens with ${next.label}.` : ` ${node.name} was not opened.`}`);
      if (next) await openWith(node, next.opener, now);
    }
  }, [ctx, openInDefaultApp, openTool, openers, say]);

  const open = useCallback((node: FileNode) => {
    const kind = kindOf(node.name);
    const { gone } = usualOpener(kind, choices, openers[kind]);
    const { choice } = usualOpener(kind, choices, openersForFile(node.id, openers[kind]));
    // A choice is gone only when what is there now is known.
    const wanted = choices[kind] ?? "";
    // "here" was a way of 0.7.1; it left without a word.
    if (gone && wanted as string !== "here" && (wanted.startsWith("app:") ? apps !== null : tools !== null || missing.includes(wanted.slice("tool:".length)))) {
      say(`What you chose for these files is not on this computer any more. They open with ${choice.label} now.`);
      const { [kind]: _gone, ...left } = choices;
      setChoices(left);
    }
    // A choice for a whole kind of file is no word to run one of them: that takes the menu, for this file.
    if (choice.opener === "default-app" && mayRun(node.name)) {
      return say(`${node.name} was not opened: its default app could run it. To do that, right-click it and choose Open with, then Default app.`);
    }
    void openWith(node, choice.opener);
  }, [apps, choices, missing, openWith, openers, say, setChoices, tools]);

  return { choices, setChoices, openers, open, openWith };
}
