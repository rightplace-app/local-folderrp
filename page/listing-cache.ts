import type { FileNode } from "@rightplace/file-navigator";
import type { AppletCtx } from "@rightplace/applet-sdk/v2";

const MAX_DIRECTORIES = 64;

interface Listing {
  promise: Promise<FileNode[]>;
  nodes?: FileNode[];
}

/** What a listing shows: names, kinds, sizes and times of its direct entries. */
function listingSignature(nodes: FileNode[]): string {
  return JSON.stringify(nodes.map((n) => [n.id, n.type, n.size ?? null, n.modifiedAt ?? null, n.ignored ?? null]));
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

  /**
   * Re-reads every ready listing of `root` through `load` (called with the directory path) and
   * keeps the fresh result when it differs, so a folder changed outside the page, at any depth,
   * shows its change without the cached tree being thrown away first. Returns whether anything
   * differed; a directory that can no longer be read is dropped.
   */
  async refresh(root: string, load: (path: string) => Promise<FileNode[]>): Promise<boolean> {
    const targets: Array<[string, Listing]> = [];
    for (const [key, listing] of this.listings) {
      const [listingRoot, path] = JSON.parse(key) as [string, string];
      if (listingRoot === root && listing.nodes) targets.push([path, listing]);
    }
    const settled = await Promise.all(targets.map(async ([path, listing]) => {
      try {
        return { path, listing, fresh: await load(path) };
      } catch {
        return { path, listing, fresh: undefined };
      }
    }));
    let changed = false;
    for (const { path, listing, fresh } of settled) {
      const key = JSON.stringify([root, path]);
      if (this.listings.get(key) !== listing) continue; // replaced or cleared while reading
      if (!fresh) {
        this.listings.delete(key);
        changed = true;
      } else if (listingSignature(fresh) !== listingSignature(listing.nodes ?? [])) {
        this.listings.set(key, { promise: Promise.resolve(fresh), nodes: fresh });
        changed = true;
      }
    }
    return changed;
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
