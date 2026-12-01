import type { FileNode } from "@rightplace/file-navigator";
import type { AppletCtx } from "@rightplace/applet-sdk/v2";

const MAX_DIRECTORIES = 64;

interface Listing {
  promise: Promise<FileNode[]>;
  nodes?: FileNode[];
}

/** Resource-scoped directory snapshots shared by consecutive mounts. */
export class LocalFolderListingCache {
  private readonly listings = new Map<string, Listing>();
  private stopListening?: () => void;

  peek(root: string, path: string): FileNode[] | undefined {
    return this.listings.get(JSON.stringify([root, path]))?.nodes;
  }

  withCachedChildren(root: string, path: string, nodes: FileNode[]): FileNode[] {
    const ancestors = new Set([path]);
    const attach = (entries: FileNode[]): FileNode[] => {
      let result: FileNode[] | undefined;
      entries.forEach((node, index) => {
        if (node.type !== "folder" || ancestors.has(node.id)) return;
        const children = this.peek(root, node.id) ?? node.children;
        if (!children) return;
        ancestors.add(node.id);
        const restored = attach(children);
        ancestors.delete(node.id);
        if (restored === node.children) return;
        result ??= entries.slice();
        result[index] = { ...node, children: restored };
      });
      return result ?? entries;
    };
    return attach(nodes);
  }

  read(root: string, path: string, load: () => Promise<FileNode[]>): Promise<FileNode[]> {
    const key = JSON.stringify([root, path]);
    const cached = this.listings.get(key);
    this.listings.delete(key);
    if (cached) {
      this.listings.set(key, cached);
      return cached.promise;
    }

    const listing: Listing = {
      promise: Promise.resolve().then(load).then((nodes) => {
        listing.nodes = nodes;
        return nodes;
      }, (error: unknown) => {
        if (this.listings.get(key) === listing) this.listings.delete(key);
        throw error;
      }),
    };
    this.listings.set(key, listing);
    if (this.listings.size > MAX_DIRECTORIES) {
      const oldest = this.listings.keys().next().value;
      if (oldest !== undefined) this.listings.delete(oldest);
    }
    return listing.promise;
  }

  clear(): void {
    this.listings.clear();
  }

  async trackResourceChanges(events: AppletCtx["sdk"]["events"], resourceId: string): Promise<void> {
    this.stopListening = await events.listen("resource-updated", (event) => {
      const change = event as { resourceId?: string; changeType?: string } | null;
      if (change?.resourceId === resourceId && change.changeType === "content") this.clear();
    });
  }

  dispose(): void {
    this.stopListening?.();
    this.stopListening = undefined;
    this.clear();
  }
}
