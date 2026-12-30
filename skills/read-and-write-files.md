# Read and Write Files in a Local Folder

Open a file's contents (text via `@rightplace/local-folder.readFile`, binary via `@rightplace/local-folder.readFileBase64`), and write changes back via `@rightplace/local-folder.writeFile` (text) or `@rightplace/local-folder.writeBinary` (bytes). Pair with `@rightplace/local-folder.createFile` / `@rightplace/local-folder.createFolder` to seed new entries before writing. Always confirms before overwriting existing files.

## When to use this skill

- The user asks "read this file" / "show me the contents of <path>" / "open foo.md in this folder".
- The user wants to dump a binary file (image, PDF) for inspection or download.
- The user wants to overwrite or append to a text file.
- The user wants to create a new empty file or directory inside the folder resource.

## Steps

### Read text

2. **Call `@rightplace/local-folder.readFile`** with `{ path, basePath }`. Returns `{ content, isText, size }`.
   - `isText: false` means the host detected non-UTF-8 bytes — don't render `content` verbatim. Switch to `@rightplace/local-folder.readFileBase64` instead.

3. **Render.** For long files, paginate or truncate around the section the user actually asked about.

### Read binary

1. **Resolve paths** as above.

2. **Call `@rightplace/local-folder.readFileBase64`** with `{ path, basePath }`. Returns a base64 string.

3. **Use case.** Pass straight through to a downstream tool that expects base64 (image preview, PDF render). Don't try to decode + summarise binary contents in chat.

### Write text

1. **Resolve paths.**

2. **Confirm overwrite.** If the file exists (`@rightplace/local-folder.stat` returns a hit), state "Overwrite <path>?" and wait for explicit yes.

3. **Call `@rightplace/local-folder.writeFile`** with `{ path, basePath, content }`. Atomic from the caller's perspective.

4. **Notify viewers.** If other applets / tabs may have the file open, follow up with `@rightplace/local-folder.resourceContentChanged` (`{ resourceId }`) so they refresh.

### Write binary

1. **Resolve paths.**

2. **Confirm overwrite.**

3. **Call `@rightplace/local-folder.writeBinary`** with `{ path, basePath, data }` where `data` is a `Uint8Array`. Use for image / archive output where base64 round-trips would be wasteful.

### Create empty file or directory

- `@rightplace/local-folder.createFile` with `{ path, basePath }` — creates an empty file. No-op if the file already exists in some host implementations; check with `@rightplace/local-folder.stat` first if you need atomic-create semantics.
- `@rightplace/local-folder.createFolder` with `{ path, basePath }` — recursive (creates parents). Safe to call on existing folders.

## Constraints

- Every path stays within `basePath`. Path traversal (`../`) outside the folder resource is rejected by the host.
- `@rightplace/local-folder.writeFile` does NOT take an `append` flag. To append, read → concat → write. Race-condition window — don't run concurrent appenders on the same file.
- `@rightplace/local-folder.readFile` decodes as UTF-8. Files with mixed encodings come back as `isText:false` + the raw bytes; do NOT trust `content` in that case.
- Binary writes via `@rightplace/local-folder.writeBinary` need a real `Uint8Array`, not a base64 string. If you have base64, write it with `@rightplace/local-folder.writeFileBase64` and `{ path, basePath, dataBase64 }` (files up to 8 MB).
- Always emit `@rightplace/local-folder.resourceContentChanged` after writes that other applets care about (image edits, doc edits) — silent writes leave stale views in other tabs.
- Don't write large files (> 50 MB) in a single call; the sidecar marshalling cost adds up. Stream via repeated chunks if you genuinely need huge writes.
