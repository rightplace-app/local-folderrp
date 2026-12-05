# Shared Files Browser

Two cp'd-verbatim host pages awaiting rewire — they live here (rather
than each applet's `src/pages/`) because both eventually share the
same bundle-local stub set (drop-zone, navigator-clipboard, transfer,
common pane menu) and the file-tree component family.

## Files

- `LocalFolderPage.tsx` — host's `ResourceLocalFolderPage` (833 LoC).
  Consumed by `applets/local-folder/`. Browses local filesystem via
  `@rightplace/file-navigator` + `cmd_fs_*` (rewires to `fs.*` host
  hooks).

- `FilesPage.tsx` — host's `ResourceFilesPage` (1102 LoC). Consumed
  by `applets/ftp/`. Browses remote SFTP/FTP via `cmd_ftp_*` (rewires
  to `ftp.*` host hooks). Branches on resourceType internally — the
  rewire keeps that branch but binds each side to its respective
  adapter.

## Rewire status — pending

Both are verbatim cp from the host. Rewire passes will:

1. Replace `@/hooks/*` / `@/lib/*` / `@/components/*` imports with
   `@shared/host-stubs` re-exports.
2. Replace `invoke("cmd_*")` calls with the per-applet adapter
   constructed in `App.tsx`.
3. `useTabParams<{resourceId}>()` → `ctx.resourceId`.
4. `useResource(...)` → `@shared/host-stubs::useResource(ctx, ...)`.
5. Native drag-drop (`getCurrentWebview`) — drop or replace with the
   eventual SDK shape.
6. `cmd_appcache_set` — replace with `ctx.sdk.viewState`.
7. `cmd_open_with_app` — wait for `system.openWith` host hook.

## Why `shared/` and not `@rightplace/files-browser` package

Decision recorded in
`docs/superpowers/specs/2026-04-29-infra-applets-extraction-plan.md`:
two consumers, source-only inlining via the existing `@shared/*`
tsconfig alias, no extra externalization shim or import-map entry.
