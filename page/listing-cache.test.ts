import { afterEach, describe, expect, it, vi } from "vitest";
import type { FileNode } from "@rightplace/file-navigator";
import { LocalFolderListingCache } from "./listing-cache.js";

const nodes: FileNode[] = [{ id: "/folder/file.txt", name: "file.txt", type: "file" }];

afterEach(() => vi.useRealTimers());

describe("Local Folder listing cache", () => {
  it("shares the in-flight and ready listings across consecutive readers", async () => {
    const cache = new LocalFolderListingCache();
    const load = vi.fn(async () => nodes);
    const first = cache.read("/folder", "/folder", load);
    expect(cache.read("/folder", "/folder", load)).toBe(first);
    await expect(first).resolves.toBe(nodes);
    expect(cache.peek("/folder", "/folder")).toBe(nodes);
    await expect(cache.read("/folder", "/folder", load)).resolves.toBe(nodes);
    expect(load).toHaveBeenCalledOnce();
  });

  it("retains an empty folder across the previous time limit until invalidated", async () => {
    vi.useFakeTimers();
    const cache = new LocalFolderListingCache();
    const load = vi.fn(async () => []);
    await cache.read("/folder", "/folder", load);
    expect(cache.peek("/folder", "/folder")).toEqual([]);
    await cache.read("/folder", "/folder", load);
    vi.advanceTimersByTime(30_000);
    expect(cache.peek("/folder", "/folder")).toEqual([]);
    await cache.read("/folder", "/folder", load);
    expect(load).toHaveBeenCalledOnce();
    cache.clear();
    await cache.read("/folder", "/folder", load);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("restores populated and empty descendant listings with the cached root", async () => {
    const cache = new LocalFolderListingCache();
    const first: FileNode = { id: "/folder/first", name: "first", type: "folder" };
    const second: FileNode = { id: "/folder/first/second", name: "second", type: "folder" };
    const load = vi.fn(async () => [first]);
    await cache.read("/folder", "/folder", load);
    await cache.read("/folder", first.id, async () => [second]);
    await cache.read("/folder", second.id, async () => []);
    const roots = await cache.read("/folder", "/folder", load);
    expect(cache.withCachedChildren("/folder", "/folder", roots)).toEqual([
      { ...first, children: [{ ...second, children: [] }] },
    ]);
    expect(first.children).toBeUndefined();
    expect(load).toHaveBeenCalledOnce();
  });

  it("invalidates only on matching content events and releases its subscription", async () => {
    const cache = new LocalFolderListingCache();
    const stop = vi.fn();
    const emit = vi.fn();
    const listen = vi.fn(async (_name: string, listener: (event: unknown) => void) => {
      emit.mockImplementation(listener);
      return stop;
    });
    await cache.trackResourceChanges({ emit: vi.fn(), listen }, "folder-resource");
    const load = vi.fn(async () => nodes);
    await cache.read("/folder", "/folder", load);
    emit({ resourceId: "other", changeType: "content" });
    emit({ resourceId: "folder-resource", changeType: "meta" });
    await cache.read("/folder", "/folder", load);
    expect(load).toHaveBeenCalledOnce();
    emit({ resourceId: "folder-resource", changeType: "content" });
    await cache.read("/folder", "/folder", load);
    expect(load).toHaveBeenCalledTimes(2);
    cache.dispose();
    expect(stop).toHaveBeenCalledOnce();
    expect(cache.peek("/folder", "/folder")).toBeUndefined();
  });

  it("keeps a fresh listing when an invalidated request completes late", async () => {
    const cache = new LocalFolderListingCache();
    let complete!: (value: FileNode[]) => void;
    const pending = new Promise<FileNode[]>((resolve) => { complete = resolve; });
    const old = cache.read("/folder", "/folder", () => pending);
    cache.clear();
    await cache.read("/folder", "/folder", async () => []);
    complete(nodes);
    await old;
    expect(cache.peek("/folder", "/folder")).toEqual([]);
  });

  it("retries a failed read and isolates listings by configured root", async () => {
    const cache = new LocalFolderListingCache();
    await expect(cache.read("/folder", "/folder/shared", async () => {
      throw new Error("directory unavailable");
    })).rejects.toThrow("directory unavailable");
    await cache.read("/folder", "/folder/shared", async () => nodes);
    expect(cache.peek("/different-root", "/folder/shared")).toBeUndefined();
    expect(cache.peek("/folder", "/folder/shared")).toBe(nodes);
  });

  it("refresh keeps a changed subfolder listing and reports whether anything differed", async () => {
    const cache = new LocalFolderListingCache();
    const sub: FileNode = { id: "/folder/sub", name: "sub", type: "folder" };
    await cache.read("/folder", "/folder", async () => [sub]);
    await cache.read("/folder", sub.id, async () => [{ id: "/folder/sub/a.txt", name: "a.txt", type: "file", size: 1 }]);
    const same = vi.fn(async (path: string) => path === "/folder"
      ? [sub]
      : [{ id: "/folder/sub/a.txt", name: "a.txt", type: "file", size: 1 } as FileNode]);
    await expect(cache.refresh("/folder", same)).resolves.toBe(false);
    const added = async (path: string) => path === "/folder"
      ? [sub]
      : [
          { id: "/folder/sub/a.txt", name: "a.txt", type: "file", size: 1 } as FileNode,
          { id: "/folder/sub/b.txt", name: "b.txt", type: "file", size: 2 } as FileNode,
        ];
    await expect(cache.refresh("/folder", added)).resolves.toBe(true);
    expect(cache.peek("/folder", sub.id)).toHaveLength(2);
    const gone = async (path: string) => {
      if (path === sub.id) throw new Error("missing");
      return [sub];
    };
    await expect(cache.refresh("/folder", gone)).resolves.toBe(true);
    expect(cache.peek("/folder", sub.id)).toBeUndefined();
  });
});
