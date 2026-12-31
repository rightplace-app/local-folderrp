// LocalFolderDataSource — the slim surface the bundle's UI consumes.
// Backed by `ctx.methods.fs.*` in Phase 1; could be swapped for a mock /
// remote / in-process impl later without touching the page component.

export interface FileEntryDto {
  id: string;
  name: string;
  entry_type: "file" | "folder";
  size: number | null;
  modified_at: number | null;
  children?: FileEntryDto[];
}

export interface FileReadResult {
  content: string;
  isText: boolean;
  size: number;
}

export interface FileStat {
  size: number;
  modified_at: number | null;
  is_dir: boolean;
}

export interface LocalFolderDataSource {
  listEntries(args: {
    path: string;
    basePath: string;
    depth?: number;
    foldersOnly?: boolean;
  }): Promise<FileEntryDto[]>;
  /** Entries below `path` whose name (or, with `content`, text) contains `query`; flat, absolute ids. */
  searchEntries(args: {
    path: string;
    basePath: string;
    query: string;
    content?: boolean;
    /** `false`: skip the name walk and return only content matches. */
    names?: boolean;
    maxResults?: number;
  }): Promise<Array<{ id: string; name: string; type: "file" | "folder"; size?: number; modifiedAt?: number }>>;
  readFile(args: { path: string; basePath: string }): Promise<FileReadResult>;
  readFileBase64(args: { path: string; basePath: string }): Promise<string>;
  stat(args: { path: string; basePath: string }): Promise<FileStat>;
  writeFile(args: { path: string; basePath: string; content: string }): Promise<void>;
  writeBinary(args: { path: string; basePath: string; data: Uint8Array }): Promise<void>;
  /** With `overwrite: false` it only makes a new file. */
  writeFileBase64(args: { path: string; basePath: string; dataBase64: string; overwrite?: boolean }): Promise<void>;
  createFile(args: { path: string; basePath: string }): Promise<void>;
  createFolder(args: { path: string; basePath: string }): Promise<void>;
  delete(args: { path: string; basePath: string }): Promise<void>;
  trash(args: { path: string; basePath: string }): Promise<void>;
  rename(args: { oldPath: string; newPath: string; basePath: string }): Promise<void>;
  copyFiles(args: {
    sources: string[];
    destDir: string;
    basePath: string;
  }): Promise<void>;
  moveFiles(args: {
    sources: string[];
    destDir: string;
    basePath: string;
  }): Promise<void>;
  gitIgnoredPaths(args: { path: string; basePath: string }): Promise<string[]>;
  notifyContentChanged(args: { resourceId: string }): Promise<void>;
  // Cross-cutting host hooks added so the page can persist favourites,
  // launch the user's preferred external editor, and seed
  // cross-applet tab state (image-editor session blob, etc.).
  updateResource(args: {
    id: string;
    name?: string;
    environment?: string;
    externalId?: string;
    status?: string;
    lastSeenAt?: number;
    configJson?: string;
  }): Promise<void>;
}
