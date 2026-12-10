// Bundle stub for the host's useResizableSections hook. Returns the
// initial section sizes and a no-op resize handler — widget panels that
// support drag-to-resize sections degrade to fixed sizes.
import { useState, useCallback } from "react";

export interface ResizableSection {
  id: string;
  defaultSize?: number;
  minSize?: number;
  maxSize?: number;
}

export function useResizableSections(sections: ResizableSection[]) {
  const [sizes, setSizes] = useState<Record<string, number>>(() => {
    const map: Record<string, number> = {};
    for (const s of sections) {
      if (s.defaultSize != null) map[s.id] = s.defaultSize;
    }
    return map;
  });
  const onResize = useCallback((id: string, size: number) => {
    setSizes((prev) => ({ ...prev, [id]: size }));
  }, []);
  return { sizes, onResize };
}
