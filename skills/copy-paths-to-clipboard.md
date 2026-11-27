# Copy File Paths to the OS Clipboard

Copy a list of absolute file paths to the OS clipboard via `@rightplace/local-folder.copyFiles` so the user can paste them into Finder, Explorer, or another app. Read-only as far as the folder resource is concerned — only the system clipboard is mutated.

## When to use this skill

- The user says "copy this file" / "I want to paste these files in Finder" / "put these on the clipboard so I can drag them somewhere".
- A workflow needs to hand a batch of files off to an external tool (the user's editor, a chat app, etc) via paste rather than drag-drop.
- The user wants to share a path quickly and pastes will land at their destination.

## Steps

2. **Build `paths[]`.** The clipboard expects ABSOLUTE filesystem paths (joined `basePath` + relative entry). Don't pass relative paths — most OSes ignore them on paste.
   - List candidates via `@rightplace/local-folder.listEntries` if you need to enumerate what's there.
   - Confirm the set with the user when there's any ambiguity ("Copy these 3 paths to your clipboard?").

3. **Call `@rightplace/local-folder.copyFiles`** with `{ paths }`. Returns `{ ok: true }` on success. Does NOT modify the folder resource.

4. **Confirm.** "Copied N path(s) to your clipboard. Paste in Finder / Explorer to use them."

## Constraints

- Paths must be absolute. Relative paths (`./foo.md`) silently no-op on paste in some OSes.
- The clipboard holds file paths, NOT contents. Pasting in a text editor yields the path string, not the file body. To paste contents, use `@rightplace/local-folder.readFile` and copy that output instead (via a different mechanism — this hook only handles file-path clipboard).
- macOS, Windows, and most Linux DEs support pasting file paths into a file manager. CLI shells will paste the path string, not the file.
- Don't auto-pre-populate the clipboard with every entry in the folder. Only copy what the user named.
- Some OSes flatten the clipboard on the next copy event — warn the user that copying anything else (text, files) will replace this list.
