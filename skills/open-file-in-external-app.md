# Open a File in an External App

Hand a file off to the user's preferred external application (VS Code, Preview, an image editor, a browser) via `@rightplace/local-folder.openWith`. The host shells out to the OS handler — no in-app preview is rendered.

## When to use this skill

- The user says "open this in VS Code" / "show me this in Preview" / "launch the PDF in the system viewer".
- A workflow has produced a file (export, render) and the user wants to inspect it in their native tool, not inside RightPlace.
- The user wants to bypass an in-app preview that's failing or doesn't support the format.

## Steps

2. **Resolve the absolute file path** (`basePath` + relative entry). `@rightplace/local-folder.openWith` expects an absolute path.

3. **Resolve `appName`.**
   - macOS: the app's display name as it appears in `/Applications` (e.g. `"Visual Studio Code"`, `"Preview"`).
   - Windows: the executable name or registered handler.
   - Linux: the desktop-file name or executable on `$PATH`.
   - When the user says "open in my editor" without naming one, ASK first — don't guess.

4. **Call `@rightplace/local-folder.openWith`** with `{ path, appName }`. Fire-and-forget — returns `{ ok: true }` once the OS hand-off succeeds. Does NOT wait for the app to load or for the user to close it.

5. **Confirm.** "Opening `<path>` in <appName>." Warn if the call returned an error — the most common cause is a typo'd app name or an app the user has not actually installed.

## Constraints

- The host does NOT validate that `appName` exists before invoking — a wrong name fails silently or with an OS-specific error popup. Confirm the name with the user when in doubt.
- The path must be absolute and inside the folder resource — `@rightplace/local-folder.openWith` accepts host-side paths but this applet only exposes its own folder resource.
- This is a fire-and-forget hand-off. There's no callback when the user closes the external app, no way to read back changes the user made there. Pair with `@rightplace/local-folder.stat` or a manual re-read if you need to know whether the file changed.
- Don't loop `@rightplace/local-folder.openWith` over a directory listing — it spawns one process per call. For batch viewing, prefer `@rightplace/local-folder.copyFiles` and let the user drop them into Finder / Explorer at once.
- Do not use this hook to launch arbitrary user-named binaries with arbitrary arguments. The hook is "open file with app", not "exec command". For shell-style commands, use a terminal-session resource instead.
