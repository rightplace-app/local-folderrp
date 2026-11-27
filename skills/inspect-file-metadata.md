# Inspect File Metadata

Look up a single entry's metadata — size, modified time, directory flag — via `@rightplace/local-folder.stat`. Used as the cheap precursor to a read or write decision (does the path exist? is it a file or a folder? is it big enough to bother streaming?). Read-only.

## When to use this skill

- The user asks "how big is <file>?" / "when was this last modified?" / "is this a file or a folder?".
- A workflow needs to branch on existence ("if `config.json` exists, read it; otherwise create it") without paying for a directory listing.
- A pre-write check ("don't overwrite if the file is bigger than 1 MB").
- A summary step that needs the size of a few specific entries without enumerating the whole tree.

## Steps

2. **Call `@rightplace/local-folder.stat`** with `{ path, basePath }`. Returns `{ size, modified_at, is_dir }`.
   - `size` is bytes. For directories the value may be `0` or implementation-defined — don't rely on it.
   - `modified_at` is a unix timestamp (seconds), or `null` if the FS doesn't track mtime.
   - `is_dir: true` for directories, `false` for files. Other entry types (symlinks, sockets) follow the host's policy — don't assume.

3. **Render.** Format size + a human-friendly date. For batch summaries, list `{ path, size, modified_at, type }` rows.

## Branching patterns

- **Existence check.** Wrap the call in try/catch. A throw means the path doesn't exist; a successful return means it does. Don't introspect error codes — the host's exact error shape varies.
- **File vs folder.** `is_dir` decides whether to call `@rightplace/local-folder.readFile` (file) vs `@rightplace/local-folder.listEntries` (folder).
- **Size-gated read.** If `size > <threshold>`, refuse to dump contents to chat and offer `@rightplace/local-folder.openWith` instead, or summarise in chunks via paginated reads.
- **Recently modified.** Use `modified_at` to sort a list; don't rely on `@rightplace/local-folder.listEntries` ordering.

## Constraints

- `@rightplace/local-folder.stat` is per-entry. To inspect many entries at once, call `@rightplace/local-folder.listEntries` with `depth: 1` — its returned rows already include `size` + `modified_at`.
- Don't confuse `size` with on-disk usage. Some filesystems report logical size; sparse files / hard links / compression all break the equivalence.
- The path must be relative to `basePath` and stay inside the folder resource. `@rightplace/local-folder.stat` of an absolute system path is rejected.
- A call with a missing path THROWS. Catch and degrade ("file does not exist") rather than letting the error bubble verbatim.
- `is_dir` does not distinguish symlink-to-dir vs real-dir. If you care, fall back to a more specific check via the OS — outside this applet's scope.
