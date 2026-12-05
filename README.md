# Local Folder

Browse a local directory natively. UI shell over fs_api primitives — engine stays in core.

Applet id: `@rightplace/local-folder`.

This repository holds the Applet's source and its history from the RightPlace Core Applets workspace. It holds no release package.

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
