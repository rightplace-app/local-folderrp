// Bundle stubs for the host's layout helpers.
// `collectLeaves` actually walks the layout tree forwarded via the host
// bridge so widget panels can resolve tab info.

interface PaneLike {
  id: string;
  resourceId?: string;
  type?: string;
}

export interface LayoutTab {
  id: string;
  path?: string;
  title?: string;
  project?: { id?: string; name?: string };
}

export interface LayoutLeaf {
  id: string;
  type: string;
  tabs: LayoutTab[];
  activeTabId: string | null;
  resourceId?: string;
  paneId?: string;
}

/**
 * Walk a layout tree (forwarded via host bridge) and collect leaf panes.
 * Handles the binary tree structure: each node is either a "leaf" or a
 * split with `children: [left, right]`.
 */
export function collectLeaves(root: unknown): LayoutLeaf[] {
  if (!root || typeof root !== "object") return [];
  const node = root as Record<string, unknown>;
  if (node.type === "leaf") {
    // Ensure tabs array exists (may be absent in minimal stubs)
    const leaf = node as unknown as LayoutLeaf;
    if (!Array.isArray(leaf.tabs)) leaf.tabs = [];
    return [leaf];
  }
  const children = (node as { children?: unknown[] }).children;
  if (Array.isArray(children)) {
    return children.flatMap((c) => collectLeaves(c));
  }
  return [];
}

export function isPane(node: unknown): node is PaneLike {
  return typeof node === "object" && node !== null && "id" in node;
}
