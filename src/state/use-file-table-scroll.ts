import { useStore } from "jotai";
import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { fileTableScrollAtom } from "./atoms.js";

function isVisibleTable(element: HTMLDivElement): boolean {
  return element.isConnected && element.clientHeight > 0 && element.clientWidth > 0
    && !element.closest(".applet-host__surface[data-applet-hidden]");
}

export function useFileTableScroll(key: string, ready: boolean) {
  const store = useStore();
  const [element, scrollRef] = useState<HTMLDivElement | null>(null);
  const pending = useRef(true);
  const getSavedTop = useCallback(() => {
    const saved = store.get(fileTableScrollAtom);
    return saved?.key === key && Number.isFinite(saved.top) ? Math.max(0, saved.top) : 0;
  }, [key, store]);
  const acceptOffset = useCallback((scrollElement: HTMLDivElement, offset: number) => {
    return ready && isVisibleTable(scrollElement) && (!pending.current || offset === getSavedTop());
  }, [getSavedTop, ready]);

  useLayoutEffect(() => {
    if (!ready || !element) return;

    const host = element.closest(".applet-host__surface");
    let frame: number | undefined;

    const cancelRestore = () => {
      pending.current = true;
      if (frame !== undefined) cancelAnimationFrame(frame);
      frame = undefined;
    };

    const restore = () => {
      if (!isVisibleTable(element)) {
        cancelRestore();
        return;
      }
      if (!pending.current || frame !== undefined) return;

      const top = getSavedTop();
      element.scrollTop = top;
      // The virtualizer can update its row range and spacers on the first
      // visible frame. Ignore interim scroll events until that layout settles.
      frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(() => {
          frame = undefined;
          if (!isVisibleTable(element)) return;
          element.scrollTop = top;
          pending.current = false;
        });
      });
    };

    const record = () => {
      if (!isVisibleTable(element)) {
        cancelRestore();
        return;
      }
      if (pending.current) return;
      const top = Math.max(0, element.scrollTop);
      const saved = store.get(fileTableScrollAtom);
      if (saved?.key !== key || saved.top !== top) store.set(fileTableScrollAtom, { key, top });
    };

    element.addEventListener("scroll", record, { passive: true });
    const size = typeof ResizeObserver !== "undefined" ? new ResizeObserver(restore) : undefined;
    size?.observe(element);
    const visibility = host && new MutationObserver(restore);
    if (visibility && host) visibility.observe(host, { attributeFilter: ["data-applet-hidden"] });
    restore();

    return () => {
      cancelRestore();
      visibility?.disconnect();
      size?.disconnect();
      element.removeEventListener("scroll", record);
    };
  }, [element, getSavedTop, key, ready, store]);

  return { scrollRef, acceptOffset };
}
