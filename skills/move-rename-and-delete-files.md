# Move, Rename, Copy, and Delete Files

Reorganise a folder resource: rename via `@rightplace/local-folder.rename`, copy a batch via `@rightplace/local-folder.copyFiles`, move a batch via `@rightplace/local-folder.moveFiles`, and remove via `@rightplace/local-folder.trash` or, for good, `@rightplace/local-folder.delete`. Read-first; never deletes without explicit user approval, never overwrites a destination silently.

## When to use this skill

- The user says "rename foo.md to bar.md" / "move these into <folder>".
- The user wants to duplicate files into another subfolder ("copy the assets into archive/").
- The user wants to clean up — "delete this file" / "remove the empty <dir>".
- A workflow has produced new artifacts and needs to file them away in the folder resource.

## Steps

### Rename or move (single)

1. **Resolve `resourceId` + `basePath`.**

2. **Confirm the target.** "Rename `<oldPath>` to `<newPath>`?" — explicit yes. If `<newPath>` already exists, warn before proceeding (the host's behaviour on collision is unspecified for rename — treat as destructive).

3. **Call `@rightplace/local-folder.rename`** with `{ oldPath, newPath, basePath }`. Both paths are relative to `basePath`. Use this for both pure renames (same dir) and cross-dir moves of a single entry.

### Copy a batch

1. **Resolve paths.**

2. **Build `sources[]`** — explicit array of relative paths the user named. Don't pull from a glob without confirming the expansion.

3. **Confirm.** "Copy <N> files into `<destDir>`?" with the list. Explicit yes.

4. **Call `@rightplace/local-folder.copyFiles`** with `{ sources, destDir, basePath }`. The host preserves filenames at the destination — collisions overwrite (verify before bulk-copying into a populated dir).

### Move a batch

1. Same shape as copy, but uses `@rightplace/local-folder.moveFiles` with `{ sources, destDir, basePath }`. The source rows are gone after the move — destructive for the source side.

2. **Notify viewers.** Follow up with `@rightplace/local-folder.resourceContentChanged` (`{ resourceId }`) so the file tree refreshes.

### Delete

1. **Resolve `path`.**

2. **Put it in the system Trash** with `@rightplace/local-folder.trash` (`{ path, basePath }`), unless the user asked to delete it for good.

3. **Delete for good** only on the user's explicit words, with `@rightplace/local-folder.delete` (`{ path, basePath }`, recursive for directories). RightPlace shows the user everything that goes and asks each time. The call answers `approval_required` and nothing is deleted yet; after their yes RightPlace runs it itself. Do not repeat the call, and never delete another way. A folder with more than 100 entries is refused: use the Trash.

4. **Notify viewers.**

## Constraints

- Every path stays within `basePath`. Trying to move/copy across folder-resource boundaries is rejected.
- `@rightplace/local-folder.copyFiles` / `@rightplace/local-folder.moveFiles` overwrite same-named entries at the destination without prompting at the host level — the prompt MUST come from this skill, before the call.
- `@rightplace/local-folder.delete` and `@rightplace/local-folder.trash` take a directory with all that is in it.
- `@rightplace/local-folder.rename` does not work cross-volume on every OS. If the host rejects a rename across mount points, fall back to copy + delete and warn the user about the loss of atomicity.
- After any write, emit `@rightplace/local-folder.resourceContentChanged` so file-tree panels in other tabs refresh. Without it the UI shows stale state.
- Don't auto-delete entries flagged by `@rightplace/local-folder.gitIgnoredPaths` without user approval — a `.env` or build artefact may be ignored on purpose.
