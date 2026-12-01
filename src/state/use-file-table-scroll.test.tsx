// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { createStore, Provider } from "jotai";
import { describe, expect, it, vi } from "vitest";
import type { FileNode, FileTableViewMode } from "@rightplace/file-navigator";
import { FileTable } from "@rightplace/file-navigator/src/components/FileTable";
import { fileTableScrollAtom } from "./atoms.js";
import { useFileTableScroll } from "./use-file-table-scroll.js";

const rows: FileNode[] = Array.from({ length: 80 }, (_, i) => ({
  id: `/folder/${i}`,
  name: `File ${i}`,
  type: "file",
}));
function FolderTable({ ready, viewMode, scrollKey }: {
  ready: boolean;
  viewMode: FileTableViewMode;
  scrollKey: string;
}) {
  const viewport = useFileTableScroll(scrollKey, ready);
  return createElement(FileTable, {
    node: null, rootData: rows, onNavigate: () => {}, viewMode,
    scrollRef: viewport.scrollRef, viewportRetention: viewport,
  });
}

describe("Local Folder main table", () => {
  it.each(["table", "grid"] as const)("keeps the %s layout on reveal and restores scroll on remount", async (viewMode) => {
    const key = JSON.stringify(["/folder", null, viewMode]);
    const rowSelector = viewMode === "table" ? "tr[data-row-id]" : "[data-grid-card]";
    const rowHeight = viewMode === "table" ? 30 : 140;
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    const observers = new Map<ResizeObserverCallback, Set<Element>>();
    vi.stubGlobal("ResizeObserver", class {
      constructor(private readonly callback: ResizeObserverCallback) {
        observers.set(callback, new Set());
      }
      observe(target: Element) { observers.get(this.callback)?.add(target); }
      unobserve(target: Element) { observers.get(this.callback)?.delete(target); }
      disconnect() { observers.delete(this.callback); }
    });
    vi.useFakeTimers();
    for (const dimension of ["clientWidth", "clientHeight", "offsetWidth", "offsetHeight"] as const) {
      vi.spyOn(HTMLElement.prototype, dimension, "get").mockImplementation(function (this: HTMLElement) {
        if (this.closest("[data-applet-hidden]")) return 0;
        if (dimension.endsWith("Width")) return 900;
        return this.hasAttribute("data-index") ? rowHeight : 450;
      });
    }
    const host = document.createElement("div");
    host.className = "applet-host__surface";
    document.body.append(host);
    const root = createRoot(host);
    const store = createStore();
    const render = (ready: boolean) => act(() => root.render(
      createElement(Provider, { store }, createElement(FolderTable, { ready, viewMode, scrollKey: key })),
    ));
    const advanceFrames = () => act(() => vi.advanceTimersByTime(40));
    const findScroller = () => host.querySelector<HTMLDivElement>("div[tabindex='0']")!;
    const reportLayout = (width: number, height: number) => act(() => {
      for (const [callback, elements] of [...observers]) {
        const entries = [...elements].map((target): ResizeObserverEntry => {
          const blockSize = height > 0 && target.hasAttribute("data-index") ? rowHeight : height;
          const size = { inlineSize: width, blockSize };
          return {
            target,
            contentRect: new DOMRectReadOnly(0, 0, width, blockSize),
            borderBoxSize: [size],
            contentBoxSize: [size],
            devicePixelContentBoxSize: [size],
          };
        });
        if (entries.length > 0) callback(entries, {} as ResizeObserver);
      }
    });
    const scroll = (element: HTMLDivElement, top: number) => {
      act(() => {
        element.scrollTop = top;
        element.dispatchEvent(new Event("scroll"));
      });
    };

    try {
      render(true);
      reportLayout(900, 450);
      advanceFrames();
      const table = findScroller();
      scroll(table, 540);
      expect(store.get(fileTableScrollAtom)).toEqual({ key, top: 540 });
      const firstRow = table.querySelector(rowSelector);
      const search = host.querySelector("input[placeholder='Search in folder…']");
      expect(firstRow).not.toBeNull();
      expect(search?.closest(".comp-file-table__breadcrumb")).not.toBeNull();

      await act(async () => { host.setAttribute("data-applet-hidden", ""); });
      scroll(table, 0);
      reportLayout(0, 0);
      expect(store.get(fileTableScrollAtom)).toEqual({ key, top: 540 });
      expect(table.querySelector(rowSelector)).toBe(firstRow);
      expect(host.querySelector("input[placeholder='Search in folder…']")).toBe(search);
      await act(async () => { host.removeAttribute("data-applet-hidden"); });
      reportLayout(900, 450);
      advanceFrames();
      act(() => vi.advanceTimersByTime(200));
      expect(findScroller()).toBe(table);
      expect(table.scrollTop).toBe(540);
      expect(table.querySelector(rowSelector)).toBe(firstRow);
      expect(host.querySelector("input[placeholder='Search in folder…']")).toBe(search);
      reportLayout(520, 450);
      const narrowSearch = host.querySelector("input[placeholder='Search in folder…']");
      expect(narrowSearch).not.toBeNull();
      expect(narrowSearch!.closest(".comp-file-table__breadcrumb")).toBeNull();

      act(() => root.render(null));
      render(false);
      const remounted = findScroller();
      expect(remounted).not.toBe(table);
      expect(remounted.scrollTop).toBe(0);
      render(true);
      advanceFrames();
      expect(remounted.scrollTop).toBe(540);
      scroll(remounted, 0);
      expect(store.get(fileTableScrollAtom)).toEqual({ key, top: 0 });
    } finally {
      act(() => root.unmount());
      host.remove();
      vi.useRealTimers();
      vi.restoreAllMocks();
      vi.unstubAllGlobals();
    }
  });
});
