# Local Folder

Browse a local directory natively. UI shell over fs_api primitives — engine stays in core.

Applet id: `@rightplace/local-folder`.

This repository holds the Applet's source and its history from the RightPlace Core Applets workspace. It holds no release package.

## Design direction: Local Folder opens no file itself

Owner, 2026-12-30. Local Folder stays light: it lists, finds, moves and hands over files, and shows none.

1. A file always opens with a RightPlace tool, in a tab of its own: Markdown and HTML with Docs, code and text with Code, pictures with Image Editor.
2. Where no tool opens the file, an app outside RightPlace does: the person's own app for that kind (Settings > "Open with other apps"), else the app the computer uses. A double-click gives that last one only files known to be shown there (documents, pictures, sound, video, plain text). Everything else could run, so it goes there only from the "Open with" menu, for that one file. PDFs open this way until a tool takes them.
3. The person changes the choice per kind of file under "Open with". No choice shows a file inside Local Folder.

Do not add a viewer, an editor or a file format's library to this page. "Convert" in the menu of images (owner, 2026-12-30) is no exception to this: it makes a new file and opens none, and its window is loaded only when it is chosen. A kind of file that needs one gets a tool, in the Applet that owns the format. The order is in `page/files-browser/open-with.ts`.

## Opened as a tool

"File & Media Explorer" opens a folder for its tab only: chosen in the system's dialog or dropped on the page, never added to the project (owner, 2027-01-01). RightPlace keeps the folder for the tab (`ctx.sdk.toolFolder`), and the same methods work on it. "Save as resource" makes a Local Folder of it. Files and several folders are not taken. Where the project has a Local Folder of its own folder, the tab becomes that one.

## Not in this repository yet

This source does not build from this repository alone. It imports, or is built with, the following, which are not included here.

Workspace packages:

- `@rightplace/applet-build`
- `@rightplace/applet-host-compat`
- `@rightplace/applet-sdk`
- `@rightplace/file-navigator`
- `rp-applet-guest` (Rust crate, the guest SDK of the Applet's methods)

Shared folders of the workspace (`shared/`):

- `shared/files-browser/`
- `shared/widgets/`

Build setup:

- the workspace `package.json` and lockfile (third-party dependency versions) and `tsconfig.json` (path aliases)
- the Vite build configuration at the workspace root: `vite.config.local-folder.ts`
- the Rust methods build script (`shared-native/build-rust-methods.mjs`) and the workspace `.cargo/config.toml`, which locates the guest crate

## License

Apache License 2.0. See [LICENSE](LICENSE).
