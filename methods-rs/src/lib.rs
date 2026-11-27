//! `@rightplace/local-folder` methods in Rust (profile `portable-wasm-v1`).
//!
//! A port of the Node sidecar methods in `../src/methods/`. Every Tauri
//! command the sidecar reached with `ctx.invoke(cmd, args)` goes through the
//! `core.invoke` command bridge (desktop-design.md section 23.1) with the same
//! args object; the commands are declared in `applet.json`
//! `portable.commands`.
//!
//! The 14 methods in `nativeCapabilities.isolatedMethods` branch on the realm
//! Core computes with the Node rule (`ctx.realm()`), as `host-ops.ts`
//! branched on `isolatedFolder(ctx)`: isolated (a granted
//! `native:capabilities`) uses `ctx.sdk.resourceFiles` on the `folder-root`
//! profile (`files.rs`; Core refuses `core.invoke` there); shared calls the
//! same `cmd_fs_*` / `cmd_git_ignored_paths` /
//! `cmd_notify_resource_content_changed` command with the same args through
//! `core.invoke`. The others (`health`, `getResourceContext`,
//! `clipboardCopyFiles`, `openWith`, `updateResource`, `setCache`) ran on the
//! shared sidecar only and keep their `cmd_*` calls through `core.invoke`.
//!
//! The Zod params schemas of the TypeScript dropped unknown keys before the
//! body ran, so the args here contain only the keys the schema declares
//! (`updateResource` and `setCache` use `.passthrough()` and keep them all).

mod files;
mod js;

use js::{to_js_string, truthy};
use rp_applet_guest::{Ctx, MethodError, Realm};
use serde_json::{json, Map, Value};

const APPLET_ID: &str = "@rightplace/local-folder";

rp_applet_guest::methods! {
    health => health,
    getResourceContext => get_resource_context,
    listEntries => list_entries,
    readFile => read_file,
    readFileBase64 => read_file_base64,
    stat => stat,
    gitIgnoredPaths => git_ignored_paths,
    writeFile => write_file,
    writeBinary => write_binary,
    createFile => create_file,
    createFolder => create_folder,
    rename => rename,
    copyFiles => copy_files,
    moveFiles => move_files,
    delete => delete_entry,
    clipboardCopyFiles => clipboard_copy_files,
    openWith => open_with,
    updateResource => update_resource,
    setCache => set_cache,
    resourceContentChanged => resource_content_changed,
}

type R = Result<Value, MethodError>;

/// The JSON kind a Zod schema field accepted.
#[derive(Clone, Copy)]
enum Kind {
    Str,
    Num,
    Bool,
    StrArray,
    NumArray,
}

impl Kind {
    fn accepts(self, v: &Value) -> bool {
        match self {
            Kind::Str => v.is_string(),
            Kind::Num => v.is_number(),
            Kind::Bool => v.is_boolean(),
            Kind::StrArray => v.as_array().is_some_and(|a| a.iter().all(Value::is_string)),
            Kind::NumArray => v.as_array().is_some_and(|a| a.iter().all(Value::is_number)),
        }
    }
}

/// Copy the declared keys; a missing or mistyped required key (or a mistyped
/// optional key) is the params validation failure the Zod schema raised
/// (`Validation failed for params`).
fn pick(params: &Value, required: &[(&str, Kind)], optional: &[(&str, Kind)]) -> Result<Map<String, Value>, MethodError> {
    let object = params.as_object();
    let mut out = Map::new();
    for (key, kind) in required {
        match object.and_then(|o| o.get(*key)) {
            Some(v) if kind.accepts(v) => {
                out.insert((*key).to_owned(), v.clone());
            }
            Some(_) => return Err(MethodError::invalid("Validation failed for params")),
            None => return Err(MethodError::invalid("Validation failed for params")),
        }
    }
    for (key, kind) in optional {
        match object.and_then(|o| o.get(*key)) {
            Some(v) if kind.accepts(v) => {
                out.insert((*key).to_owned(), v.clone());
            }
            Some(_) => return Err(MethodError::invalid("Validation failed for params")),
            None => {}
        }
    }
    Ok(out)
}

/// `ctx.invoke(cmd, args)` of the Node sidecar.
fn invoke(ctx: &Ctx, cmd: &str, args: Value) -> R {
    Ok(ctx.op("core.invoke", json!({ "cmd": cmd, "args": args }))?)
}

/// `isolatedFolder(ctx) == null` of `host-ops.ts`: the shared sidecar.
fn shared(ctx: &Ctx) -> bool {
    ctx.realm() == Realm::Shared
}

fn health(ctx: &Ctx, _: Value) -> R {
    let applet = if ctx.applet_id.is_empty() { APPLET_ID.to_owned() } else { ctx.applet_id.clone() };
    Ok(json!({ "ok": true, "appletId": applet, "pid": 0, "nodeVersion": "unknown", "serverTs": rp_applet_guest::now_ms() as i64 }))
}

const PATH_BASE: &[(&str, Kind)] = &[("path", Kind::Str), ("basePath", Kind::Str)];
const PROFILE: &str = "folder-root";
const PREFIX: &str = "local_folder";

/// The two strings of a `{ path, basePath }` params object.
fn path_base(args: &Map<String, Value>) -> (String, String) {
    let text = |key: &str| args[key].as_str().unwrap_or_default().to_owned();
    (text("path"), text("basePath"))
}

fn list_entries(ctx: &Ctx, params: Value) -> R {
    let args = pick(&params, PATH_BASE, &[("depth", Kind::Num), ("foldersOnly", Kind::Bool)])?;
    if shared(ctx) {
        return invoke(ctx, "cmd_fs_list_entries", Value::Object(args));
    }
    let (path, base) = path_base(&args);
    let folder = files::open(ctx, PROFILE, PREFIX)?;
    let mut options = Map::new();
    for key in ["depth", "foldersOnly"] {
        if let Some(v) = args.get(key) {
            options.insert(key.into(), v.clone());
        }
    }
    let entries = folder.list(&folder.relative_to(&base, &path)?, Value::Object(options))?;
    Ok(Value::Array(entries.iter().map(|e| files::to_fs_entry(&base, e)).collect()))
}
fn read_file(ctx: &Ctx, params: Value) -> R {
    let args = pick(&params, PATH_BASE, &[])?;
    if shared(ctx) {
        return invoke(ctx, "cmd_fs_read_file", Value::Object(args));
    }
    let (path, base) = path_base(&args);
    let folder = files::open(ctx, PROFILE, PREFIX)?;
    Ok(json!({ "content": folder.read_text(&folder.relative_to(&base, &path)?)? }))
}
fn read_file_base64(ctx: &Ctx, params: Value) -> R {
    let args = pick(&params, PATH_BASE, &[])?;
    if shared(ctx) {
        return invoke(ctx, "cmd_fs_read_file_base64", Value::Object(args));
    }
    let (path, base) = path_base(&args);
    let folder = files::open(ctx, PROFILE, PREFIX)?;
    folder.read_binary_base64(&folder.relative_to(&base, &path)?)
}
fn stat(ctx: &Ctx, params: Value) -> R {
    let args = pick(&params, PATH_BASE, &[])?;
    if shared(ctx) {
        return invoke(ctx, "cmd_fs_stat", Value::Object(args));
    }
    let (path, base) = path_base(&args);
    let folder = files::open(ctx, PROFILE, PREFIX)?;
    folder.stat(&folder.relative_to(&base, &path)?)
}
fn git_ignored_paths(ctx: &Ctx, params: Value) -> R {
    let args = pick(&params, PATH_BASE, &[])?;
    if shared(ctx) {
        return invoke(ctx, "cmd_git_ignored_paths", Value::Object(args));
    }
    let (path, base) = path_base(&args);
    let folder = files::open(ctx, PROFILE, PREFIX)?;
    let entries = folder.list(&folder.relative_to(&base, &path)?, json!({ "markIgnored": true }))?;
    Ok(Value::Array(entries.iter().filter(|e| e.ignored).map(|e| json!(e.name)).collect()))
}
fn write_file(ctx: &Ctx, params: Value) -> R {
    let args = pick(&params, &[("path", Kind::Str), ("basePath", Kind::Str), ("content", Kind::Str)], &[])?;
    if shared(ctx) {
        return invoke(ctx, "cmd_fs_write_file", Value::Object(args));
    }
    let (path, base) = path_base(&args);
    let folder = files::open(ctx, PROFILE, PREFIX)?;
    folder.write_text(&folder.relative_to(&base, &path)?, args["content"].as_str().unwrap_or_default(), true)?;
    Ok(Value::Null)
}
fn write_binary(ctx: &Ctx, params: Value) -> R {
    let args = pick(&params, &[("path", Kind::Str), ("basePath", Kind::Str), ("data", Kind::NumArray)], &[])?;
    if shared(ctx) {
        return invoke(ctx, "cmd_fs_write_binary", Value::Object(args));
    }
    let (path, base) = path_base(&args);
    let folder = files::open(ctx, PROFILE, PREFIX)?;
    let data = args["data"].as_array().cloned().unwrap_or_default();
    folder.write_binary(&folder.relative_to(&base, &path)?, &data, true)?;
    Ok(Value::Null)
}
fn create_file(ctx: &Ctx, params: Value) -> R {
    let args = pick(&params, PATH_BASE, &[])?;
    if shared(ctx) {
        return invoke(ctx, "cmd_fs_create_file", Value::Object(args));
    }
    let (path, base) = path_base(&args);
    let folder = files::open(ctx, PROFILE, PREFIX)?;
    folder.write_text(&folder.relative_to(&base, &path)?, "", false)?;
    Ok(Value::Null)
}
fn create_folder(ctx: &Ctx, params: Value) -> R {
    let args = pick(&params, PATH_BASE, &[])?;
    if shared(ctx) {
        return invoke(ctx, "cmd_fs_create_folder", Value::Object(args));
    }
    let (path, base) = path_base(&args);
    let folder = files::open(ctx, PROFILE, PREFIX)?;
    folder.mkdir(&folder.relative_to(&base, &path)?)?;
    Ok(Value::Null)
}
fn rename(ctx: &Ctx, params: Value) -> R {
    let args = pick(&params, &[("oldPath", Kind::Str), ("newPath", Kind::Str), ("basePath", Kind::Str)], &[])?;
    if shared(ctx) {
        return invoke(ctx, "cmd_fs_rename", Value::Object(args));
    }
    let text = |key: &str| args[key].as_str().unwrap_or_default().to_owned();
    let folder = files::open(ctx, PROFILE, PREFIX)?;
    let from = folder.relative_to(&text("basePath"), &text("oldPath"))?;
    let to = folder.relative_to(&text("basePath"), &text("newPath"))?;
    folder.rename(&from, &to)?;
    Ok(Value::Null)
}

/// `copyFiles` / `moveFiles`. Shared: the command with `sources` sent as
/// `sourcePaths`. Isolated: the relative results come back as absolute paths.
fn into_dir(ctx: &Ctx, params: &Value, copy: bool) -> R {
    let args = pick(params, &[("sources", Kind::StrArray), ("destDir", Kind::Str), ("basePath", Kind::Str)], &[])?;
    if shared(ctx) {
        let cmd = if copy { "cmd_fs_copy_files" } else { "cmd_fs_move_files" };
        return invoke(ctx, cmd, json!({ "sourcePaths": args["sources"], "destDir": args["destDir"], "basePath": args["basePath"] }));
    }
    let base = args["basePath"].as_str().unwrap_or_default().to_owned();
    let folder = files::open(ctx, PROFILE, PREFIX)?;
    let mut sources = Vec::new();
    for source in args["sources"].as_array().into_iter().flatten() {
        sources.push(folder.relative_to(&base, source.as_str().unwrap_or_default())?);
    }
    let dest = folder.relative_to(&base, args["destDir"].as_str().unwrap_or_default())?;
    let done = if copy { folder.copy_into(&sources, &dest)? } else { folder.move_into(&sources, &dest)? };
    folder.absolute_list(&base, &done, if copy { "created" } else { "moved" })
}
fn copy_files(ctx: &Ctx, params: Value) -> R {
    into_dir(ctx, &params, true)
}
fn move_files(ctx: &Ctx, params: Value) -> R {
    into_dir(ctx, &params, false)
}
fn delete_entry(ctx: &Ctx, params: Value) -> R {
    let args = pick(&params, PATH_BASE, &[])?;
    if shared(ctx) {
        return invoke(ctx, "cmd_fs_delete", Value::Object(args));
    }
    let (path, base) = path_base(&args);
    let folder = files::open(ctx, PROFILE, PREFIX)?;
    folder.delete(&folder.relative_to(&base, &path)?)?;
    Ok(Value::Null)
}
fn clipboard_copy_files(ctx: &Ctx, params: Value) -> R {
    let args = pick(&params, &[("paths", Kind::StrArray)], &[])?;
    invoke(ctx, "cmd_clipboard_copy_files", Value::Object(args))
}
fn open_with(ctx: &Ctx, params: Value) -> R {
    let args = pick(&params, &[("path", Kind::Str)], &[("appId", Kind::Str)])?;
    invoke(ctx, "cmd_open_with_app", Value::Object(args))
}

/// `z.object({ ... }).passthrough()`: every key is kept; the required ones are checked.
fn passthrough(params: &Value, required: &[(&str, Kind)]) -> Result<Map<String, Value>, MethodError> {
    pick(params, required, &[])?;
    Ok(params.as_object().cloned().unwrap_or_default())
}

fn update_resource(ctx: &Ctx, params: Value) -> R {
    let mut all = passthrough(&params, &[("id", Kind::Str)])?;
    let id = all.remove("id").unwrap_or(Value::Null);
    invoke(ctx, "cmd_update_resource", json!({ "id": id, "params": Value::Object(all) }))
}
fn set_cache(ctx: &Ctx, params: Value) -> R {
    let all = passthrough(&params, &[("key", Kind::Str), ("value", Kind::Str)])?;
    invoke(ctx, "cmd_appcache_set", Value::Object(all))
}
/// Shared: `cmd_notify_resource_content_changed`. Isolated:
/// `notifyContentChanged` of `folder-files.ts`, bind, then notify.
fn resource_content_changed(ctx: &Ctx, params: Value) -> R {
    let args = pick(&params, &[("resourceId", Kind::Str)], &[])?;
    if shared(ctx) {
        return invoke(ctx, "cmd_notify_resource_content_changed", Value::Object(args));
    }
    let bound = ctx.op("session.bindCurrent", json!({}))?;
    let binding = bound["bindingRef"].clone();
    ctx.op("resource.notifyContentChanged", json!({ "resourceId": args["resourceId"], "bindingRef": binding }))?;
    Ok(Value::Null)
}

fn get_resource_context(ctx: &Ctx, params: Value) -> R {
    let args = pick(&params, &[("resourceId", Kind::Str)], &[])?;
    let resource_id = args["resourceId"].as_str().unwrap_or_default().to_owned();
    let mut lines: Vec<String> = vec!["# Local Folder".into(), String::new(), format!("- **Resource:** `{resource_id}`")];

    let mut folder_path: Value = Value::Null;
    let mut resource_name: Option<String> = None;
    // A failed `cmd_get_resource` degrades gracefully (the TS swallowed it).
    if let Ok(row) = invoke(ctx, "cmd_get_resource", json!({ "id": resource_id })) {
        if truthy(&row) {
            if truthy(&row["name"]) {
                resource_name = Some(to_js_string(&row["name"]));
            }
            if truthy(&row["configJson"]) {
                // Parse errors leave folderPath null; `null` config throws in the
                // TS property read, which the same try block swallowed.
                if let Some(cfg) = row["configJson"].as_str().and_then(|s| serde_json::from_str::<Value>(s).ok()) {
                    if !cfg.is_null() {
                        // `cfg.rootPath ?? cfg.folderPath ?? null`
                        folder_path = if !cfg["rootPath"].is_null() { cfg["rootPath"].clone() } else { cfg["folderPath"].clone() };
                    }
                }
            }
        }
    }

    if let Some(name) = &resource_name {
        lines.push(format!("- **Name:** {name}"));
    }
    if truthy(&folder_path) {
        lines.push(format!("- **Folder path:** `{}`", to_js_string(&folder_path)));
    } else {
        lines.push("- **Folder path:** _(unresolved)_".into());
    }
    lines.push(String::new());

    if truthy(&folder_path) {
        match invoke(ctx, "cmd_fs_list_entries", json!({ "path": "", "basePath": folder_path, "depth": 1 })) {
            Ok(entries) => {
                if let Err(()) = describe_entries(&entries, &mut lines) {
                    lines.push("_(unable to list folder contents)_".into());
                }
            }
            Err(_) => lines.push("_(unable to list folder contents)_".into()),
        }
    }

    Ok(json!({ "markdown": format!("{}\n", lines.join("\n")) }))
}

/// The body of the TS `try` around the listing. `Err` is a thrown TypeError
/// (a `null` entry, or a truthy non-string `name`); lines pushed before it
/// stay, as in the TS.
fn describe_entries(entries: &Value, lines: &mut Vec<String>) -> Result<(), ()> {
    let items: &[Value] = entries.as_array().map(Vec::as_slice).unwrap_or(&[]);
    // `items.filter((e) => e.entry_type === ...)` reads a property of every entry.
    if items.iter().any(Value::is_null) {
        return Err(());
    }
    let count = |kind: &str| items.iter().filter(|e| e["entry_type"] == kind).count();
    lines.push(format!("- **Top-level files:** {}", count("file")));
    lines.push(format!("- **Top-level folders:** {}", count("folder")));
    lines.push(String::new());

    if items.is_empty() {
        lines.push("_(folder is empty or unreadable)_".into());
        return Ok(());
    }
    let mut recent: Vec<&Value> = items.iter().filter(|e| e["modified_at"].is_number()).collect();
    // Array.prototype.sort is stable; `sort_by` is too.
    recent.sort_by(|a, b| {
        let key = |e: &Value| e["modified_at"].as_f64().unwrap_or(0.0);
        key(b).partial_cmp(&key(a)).unwrap_or(std::cmp::Ordering::Equal)
    });
    recent.truncate(10);
    if recent.is_empty() {
        return Ok(());
    }
    lines.push("## Recently modified".into());
    lines.push(String::new());
    lines.push("| name | type | size |".into());
    lines.push("|---|---|---|".into());
    for e in recent {
        let name = &e["name"];
        let safe_name = if !truthy(name) {
            "(unnamed)".to_owned()
        } else if let Some(s) = name.as_str() {
            s.replace('|', "\\|").replace('\n', " ")
        } else {
            return Err(()); // `.replace` is not a function
        };
        let kind = if e["entry_type"].is_null() { "?".to_owned() } else { to_js_string(&e["entry_type"]) };
        let size = if e["size"].is_number() { to_js_string(&e["size"]) } else { "—".to_owned() };
        lines.push(format!("| {safe_name} | {kind} | {size} |"));
    }
    Ok(())
}

#[cfg(test)]
mod tests;
