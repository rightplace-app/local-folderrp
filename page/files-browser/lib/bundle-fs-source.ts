// Bundle equivalent of the host's `tauriFsSource`. Same surface shape,
// every cmd_fs_* call routed through the LocalFolderDataSource adapter
// instead of `invoke()`. Drop-in replacement for cp'd LocalFolderPage.

import type { AsyncFileSource, FileNode } from "@rightplace/file-navigator";

export interface FsAdapter {
  listEntries(args: {
    path: string;
    basePath: string;
    depth?: number;
    foldersOnly?: boolean;
  }): Promise<FileNode[]>;
  readFile(args: {
    path: string;
    basePath: string;
  }): Promise<{ content: string; isText: boolean; size: number }>;
  writeFile(args: {
    path: string;
    basePath: string;
    content: string;
  }): Promise<void>;
  writeBinary(args: {
    path: string;
    basePath: string;
    data: Uint8Array;
  }): Promise<void>;
  createFile(args: { path: string; basePath: string }): Promise<void>;
  createFolder(args: { path: string; basePath: string }): Promise<void>;
  delete(args: { path: string; basePath: string }): Promise<void>;
  trash(args: { path: string; basePath: string }): Promise<void>;
  rename(args: {
    oldPath: string;
    newPath: string;
    basePath: string;
  }): Promise<void>;
  copyFiles(args: {
    sources: string[];
    destDir: string;
    basePath: string;
  }): Promise<string[] | void>;
  moveFiles(args: {
    sources: string[];
    destDir: string;
    basePath: string;
  }): Promise<string[] | void>;
  gitIgnoredPaths(args: { path: string; basePath: string }): Promise<string[]>;
}

function tagIgnored(entries: FileNode[], ignoredNames: string[]): FileNode[] {
  if (ignoredNames.length === 0) return entries;
  const set = new Set(ignoredNames);
  return entries.map((e) => (set.has(e.name) ? { ...e, ignored: true } : e));
}

export function createBundleFsSource(
  adapter: FsAdapter,
  basePath: string,
): AsyncFileSource {
  // Guard: if basePath is missing the resource hasn't been initialized yet
  // (e.g. just-created shopify/wp store before folderTemplate materializes).
  // Returning empty roots avoids firing `gitIgnoredPaths` / `listEntries`
  // with `path: undefined`, which trips the applet validator and surfaces
  // a global METHOD_VALIDATION_FAILED event despite the local `.catch`.
  const hasBase = typeof basePath === "string" && basePath.length > 0;
  return {
    async fetchRoots(opts) {
      if (!hasBase) return [];
      const [entries, ignored] = await Promise.all([
        adapter.listEntries({
          path: basePath,
          basePath,
          depth: 1,
          foldersOnly: opts?.foldersOnly ?? false,
        }),
        adapter.gitIgnoredPaths({ path: basePath, basePath }).catch(() => [] as string[]),
      ]);
      return tagIgnored(entries, ignored);
    },
    async fetchChildren(folderId, opts) {
      if (!hasBase || !folderId) return [];
      const [entries, ignored] = await Promise.all([
        adapter.listEntries({
          path: folderId,
          basePath,
          depth: 1,
          foldersOnly: opts?.foldersOnly ?? false,
        }),
        adapter.gitIgnoredPaths({ path: folderId, basePath }).catch(() => [] as string[]),
      ]);
      return tagIgnored(entries, ignored);
    },
  };
}

export async function readFileContent(
  adapter: FsAdapter,
  path: string,
  basePath: string,
): Promise<string> {
  const r = await adapter.readFile({ path, basePath });
  return r.content;
}

export async function writeFileContent(
  adapter: FsAdapter,
  path: string,
  basePath: string,
  content: string,
): Promise<void> {
  await adapter.writeFile({ path, basePath, content });
}

export async function createFile(
  adapter: FsAdapter,
  path: string,
  basePath: string,
): Promise<void> {
  await adapter.createFile({ path, basePath });
}

export async function createFolder(
  adapter: FsAdapter,
  path: string,
  basePath: string,
): Promise<void> {
  await adapter.createFolder({ path, basePath });
}

export async function deleteEntry(
  adapter: FsAdapter,
  path: string,
  basePath: string,
): Promise<void> {
  await adapter.delete({ path, basePath });
}

export async function trashEntry(
  adapter: FsAdapter,
  path: string,
  basePath: string,
): Promise<void> {
  await adapter.trash({ path, basePath });
}

export async function renameEntry(
  adapter: FsAdapter,
  oldPath: string,
  newPath: string,
  basePath: string,
): Promise<void> {
  await adapter.rename({ oldPath, newPath, basePath });
}

export async function copyFiles(
  adapter: FsAdapter,
  sourcePaths: string[],
  destDir: string,
  basePath: string,
): Promise<string[]> {
  const r = await adapter.copyFiles({ sources: sourcePaths, destDir, basePath });
  return Array.isArray(r) ? r : [];
}

export async function moveFiles(
  adapter: FsAdapter,
  sourcePaths: string[],
  destDir: string,
  basePath: string,
): Promise<string[]> {
  const r = await adapter.moveFiles({ sources: sourcePaths, destDir, basePath });
  return Array.isArray(r) ? r : [];
}

export async function writeBinaryFile(
  adapter: FsAdapter,
  path: string,
  basePath: string,
  data: number[],
): Promise<void> {
  await adapter.writeBinary({
    path,
    basePath,
    data: new Uint8Array(data),
  });
}
