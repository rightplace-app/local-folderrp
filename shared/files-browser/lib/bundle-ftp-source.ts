// Bundle equivalent of the host's `ftpFsSource`. Same surface, every
// `cmd_ftp_*` call routed through the FtpDataSource adapter instead of
// `invoke()`. Drop-in replacement for cp'd FilesPage.

import type { AsyncFileSource } from "@rightplace/file-navigator";

export interface FtpAdapter {
  connect(args: { resourceId: string }): Promise<void>;
  disconnect(args: { resourceId: string }): Promise<void>;
  listEntries(args: { resourceId: string; path: string }): Promise<unknown[]>;
  readFile(args: { resourceId: string; path: string }): Promise<{
    content_base64?: string;
    content?: string;
    size: number;
    is_text?: boolean;
  }>;
  rename(args: { resourceId: string; oldPath: string; newPath: string }): Promise<void>;
  deleteFile(args: { resourceId: string; path: string }): Promise<void>;
  deleteDir(args: { resourceId: string; path: string }): Promise<void>;
  createDir(args: { resourceId: string; path: string }): Promise<void>;
  createFile(args: { resourceId: string; path: string }): Promise<void>;
  writeFile(args: {
    resourceId: string;
    path: string;
    contentBase64: string;
  }): Promise<void>;
  stageForDrag(args: {
    resourceId: string;
    paths: string[];
  }): Promise<string[]>;
}

export function createBundleFtpFsSource(
  adapter: FtpAdapter,
  resourceId: string,
): AsyncFileSource {
  return {
    async fetchRoots() {
      return adapter.listEntries({ resourceId, path: "/" }) as Promise<
        AsyncFileSource extends { fetchRoots: () => Promise<infer R> } ? R : never
      >;
    },
    async fetchChildren(folderId) {
      return adapter.listEntries({ resourceId, path: folderId }) as Promise<
        AsyncFileSource extends { fetchChildren: (id: string) => Promise<infer R> } ? R : never
      >;
    },
  };
}

export function ftpReadFile(adapter: FtpAdapter, resourceId: string, path: string) {
  return adapter.readFile({ resourceId, path }).then((r) => ({
    content: r.content ?? r.content_base64 ?? "",
    size: r.size,
  }));
}

export function ftpWriteFile(
  adapter: FtpAdapter,
  resourceId: string,
  path: string,
  contentBase64: string,
) {
  return adapter.writeFile({ resourceId, path, contentBase64 });
}

export function ftpCreateFile(
  adapter: FtpAdapter,
  resourceId: string,
  path: string,
) {
  return adapter.createFile({ resourceId, path });
}

export function ftpCreateDir(
  adapter: FtpAdapter,
  resourceId: string,
  path: string,
) {
  return adapter.createDir({ resourceId, path });
}

export function ftpDeleteFile(
  adapter: FtpAdapter,
  resourceId: string,
  path: string,
) {
  return adapter.deleteFile({ resourceId, path });
}

export function ftpDeleteDir(
  adapter: FtpAdapter,
  resourceId: string,
  path: string,
) {
  return adapter.deleteDir({ resourceId, path });
}

export function ftpRename(
  adapter: FtpAdapter,
  resourceId: string,
  oldPath: string,
  newPath: string,
) {
  return adapter.rename({ resourceId, oldPath, newPath });
}

// Tree cache stub — host's ftpTreeCache lived in module-level state.
// Bundle scope: per-applet-mount Map.
const treeCache = new Map<string, unknown>();
export function getFtpTreeCache(resourceId: string): unknown {
  return treeCache.get(resourceId);
}
export function setFtpTreeCache(resourceId: string, tree: unknown): void {
  treeCache.set(resourceId, tree);
}
