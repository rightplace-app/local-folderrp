# Browse a Local Folder

Walk a folder resource's directory tree and render entry summaries. List entries (recursively or shallow, optionally folders-only) via `@rightplace/local-folder.listEntries`, dim git-ignored items via `@rightplace/local-folder.gitIgnoredPaths`, and look up a single entry's metadata via `@rightplace/local-folder.stat`. Read-only — never mutates anything.

## When to use this skill

- The user asks "what's in <folder>?" / "list the files in this resource" / "show me the directory tree".
- The user wants to filter to subfolders only ("show me just the directories under src/").
- The user wants to know which files are git-ignored before acting on them.
- A workflow needs to enumerate file paths before reading or copying them.

## Steps

### Resolve the resource

1. **Locate `resourceId`.** Don't auto-pick. Confirm with the user when ambiguous.

### List entries

1. **Call `@rightplace/local-folder.listEntries`** with `{ path, basePath, depth?, foldersOnly? }`.
   - `path` is the relative subdirectory under `basePath` (use `""` for the root of the folder resource).
   - `depth` defaults to `1` (shallow). Pass a small integer (`2` / `3`) for limited recursion. Large depths can be expensive for big trees — confirm before running with `depth >= 4`.
   - `foldersOnly: true` filters to directory entries only.

2. **Render.** Returns `Array<{ id, name, entry_type, size, modified_at, children? }>`. `entry_type` is `"file"` or `"folder"`. Format names + sizes; don't paste binary blobs.

### Highlight git-ignored entries

1. **Call `@rightplace/local-folder.gitIgnoredPaths`** with `{ dirPath }` where `dirPath` is the absolute directory whose ignored children you want.
2. Returns `string[]` of ignored paths. Cross-reference with the listing to grey them out in summaries — useful when the user asks "what's tracked vs ignored?".

### Inspect one entry

- Use `@rightplace/local-folder.stat` with `{ path, basePath }` for `{ size, modified_at, is_dir }` on a single entry without listing the parent.

## Constraints

- All paths are constrained to `basePath`. The host rejects anything that escapes (`../..` etc) — don't try to traverse out of the folder resource.
- `@rightplace/local-folder.listEntries` does NOT follow symlinks across mount boundaries — entries may differ from what `find` would print on the CLI.
- Don't recurse blindly into very deep trees (`node_modules`, `.git`). Prefer `foldersOnly: true` plus a manual descent on user-specified subdirs.
- `modified_at` is a unix timestamp (seconds). Render as a human date when summarising "recently modified" items.
- `@rightplace/local-folder.gitIgnoredPaths` only returns hits when the folder is inside a git repo. Empty array does NOT mean "git repo with no ignores" — it can also mean "not a git repo".
