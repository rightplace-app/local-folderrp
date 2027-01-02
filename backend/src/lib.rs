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
//! `updateResource`) ran on the
//! shared sidecar only and keep their `cmd_*` calls through `core.invoke`.
//!
//! The Zod params schemas of the TypeScript dropped unknown keys before the
//! body ran, so the args here contain only the keys the schema declares
//! (`updateResource` uses `.passthrough()` and keeps them all).

mod files;
mod js;

use js::{to_js_string, truthy};
use rp_applet_guest::{Ctx, MethodError};
use serde_json::{json, Map, Value};

const APPLET_ID: &str = "@rightplace/local-folder";

rp_applet_guest::methods! {
    health => health,
    getResourceContext => get_resource_context,
    listEntries => list_entries,
    searchEntries => search_entries,
    readFile => read_file,
    readFileBase64 => read_file_base64,
    stat => stat,
    gitIgnoredPaths => git_ignored_paths,
    writeFile => write_file,
    writeBinary => write_binary,
    writeFileBase64 => write_file_base64,
    createFile => create_file,
    createFolder => create_folder,
    rename => rename,
    copyFiles => copy_files,
    moveFiles => move_files,
    delete => delete_entry,
    trash => trash_entry,
    checkApproval => check_approval,
    updateResource => update_resource,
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
/// Results `searchEntries` returns at most, unless the caller asks for fewer.
const SEARCH_MAX_RESULTS: usize = 500;
/// Folders one name search lists at most, so a huge tree cannot stall it.
const SEARCH_MAX_FOLDERS: usize = 5000;

/// Case-insensitive name match of a `searchEntries` query.
fn name_matches(name: &str, query_lower: &str) -> bool {
    name.to_lowercase().contains(query_lower)
}

/// Every entry below `path` whose name contains `query` (case-insensitive),
/// walking the whole subtree breadth-first and skipping git-ignored entries.
/// With `content: true` it adds the files whose text contains `query`;
/// `names: false` skips the name walk, so a caller can show name matches
/// first and fetch the slower content matches in a second call.
/// Returns the `listEntries` entry shape, flat, with absolute ids.
fn search_entries(ctx: &Ctx, params: Value) -> R {
    let args = pick(
        &params,
        &[("path", Kind::Str), ("basePath", Kind::Str), ("query", Kind::Str)],
        &[("content", Kind::Bool), ("names", Kind::Bool), ("maxResults", Kind::Num)],
    )?;
    let (path, base) = path_base(&args);
    let query = args["query"].as_str().unwrap_or_default().trim().to_owned();
    if query.is_empty() {
        return Ok(json!([]));
    }
    let limit = args
        .get("maxResults")
        .and_then(Value::as_f64)
        .filter(|n| n.is_finite() && *n >= 1.0)
        .map_or(SEARCH_MAX_RESULTS, |n| (n as usize).min(SEARCH_MAX_RESULTS));
    let folder = files::open(ctx, PROFILE, PREFIX)?;
    let start = folder.relative_to(&base, &path)?;
    let query_lower = query.to_lowercase();

    let mut found: Vec<Value> = Vec::new();
    let mut seen = std::collections::HashSet::new();
    let walk_names = args.get("names").and_then(Value::as_bool) != Some(false);
    let mut queue = if walk_names {
        std::collections::VecDeque::from([start.clone()])
    } else {
        std::collections::VecDeque::new()
    };
    let mut listed = 0usize;
    while let Some(dir) = queue.pop_front() {
        if found.len() >= limit || listed >= SEARCH_MAX_FOLDERS {
            break;
        }
        listed += 1;
        // A folder that cannot be read (permissions, removed meanwhile) is skipped.
        let Ok(entries) = folder.list(&dir, json!({ "depth": 1, "markIgnored": true })) else { continue };
        for entry in entries.iter().filter(|e| !e.ignored) {
            if entry.directory {
                queue.push_back(entry.path.clone());
            }
            if found.len() < limit && name_matches(&entry.name, &query_lower) {
                seen.insert(entry.path.clone());
                found.push(files::to_fs_entry(&base, entry));
            }
        }
    }

    if args.get("content").and_then(Value::as_bool) == Some(true) && found.len() < limit {
        let hits = folder.search_content(&start, &query)?;
        for file in hits.get("files").and_then(Value::as_array).into_iter().flatten() {
            if found.len() >= limit {
                break;
            }
            let Some(rel) = file.get("filePath").and_then(Value::as_str) else { continue };
            if !seen.insert(rel.to_owned()) {
                continue;
            }
            let name = file.get("fileName").and_then(Value::as_str).unwrap_or(rel);
            found.push(json!({ "id": files::absolute(&base, rel), "name": name, "type": "file" }));
        }
    }
    Ok(Value::Array(found))
}

fn read_file(ctx: &Ctx, params: Value) -> R {
    let args = pick(&params, PATH_BASE, &[])?;
    let (path, base) = path_base(&args);
    let folder = files::open(ctx, PROFILE, PREFIX)?;
    Ok(json!({ "content": folder.read_text(&folder.relative_to(&base, &path)?)? }))
}
fn read_file_base64(ctx: &Ctx, params: Value) -> R {
    let args = pick(&params, PATH_BASE, &[])?;
    let (path, base) = path_base(&args);
    let folder = files::open(ctx, PROFILE, PREFIX)?;
    folder.read_binary_base64(&folder.relative_to(&base, &path)?)
}
fn stat(ctx: &Ctx, params: Value) -> R {
    let args = pick(&params, PATH_BASE, &[])?;
    let (path, base) = path_base(&args);
    let folder = files::open(ctx, PROFILE, PREFIX)?;
    folder.stat(&folder.relative_to(&base, &path)?)
}
fn git_ignored_paths(ctx: &Ctx, params: Value) -> R {
    let args = pick(&params, PATH_BASE, &[])?;
    let (path, base) = path_base(&args);
    let folder = files::open(ctx, PROFILE, PREFIX)?;
    let entries = folder.list(&folder.relative_to(&base, &path)?, json!({ "markIgnored": true }))?;
    Ok(Value::Array(entries.iter().filter(|e| e.ignored).map(|e| json!(e.name)).collect()))
}
fn expected(args: &Map<String, Value>) -> Option<&str> {
    args.get("expectedSha256").and_then(Value::as_str)
}
fn write_file(ctx: &Ctx, params: Value) -> R {
    let args = pick(&params, &[("path", Kind::Str), ("basePath", Kind::Str), ("content", Kind::Str)], &[("expectedSha256", Kind::Str)])?;
    let (path, base) = path_base(&args);
    let folder = files::open(ctx, PROFILE, PREFIX)?;
    folder.write_text(&folder.relative_to(&base, &path)?, args["content"].as_str().unwrap_or_default(), true, expected(&args))?;
    Ok(Value::Null)
}
fn write_binary(ctx: &Ctx, params: Value) -> R {
    let args = pick(&params, &[("path", Kind::Str), ("basePath", Kind::Str), ("data", Kind::NumArray)], &[])?;
    let (path, base) = path_base(&args);
    let folder = files::open(ctx, PROFILE, PREFIX)?;
    let data = args["data"].as_array().cloned().unwrap_or_default();
    folder.write_binary(&folder.relative_to(&base, &path)?, &data, true)?;
    Ok(Value::Null)
}
/// The counterpart of `readFileBase64`: replaces a file with the bytes of a base64 text, or with
/// `overwrite: false` only makes a new one.
fn write_file_base64(ctx: &Ctx, params: Value) -> R {
    let args = pick(&params, &[("path", Kind::Str), ("basePath", Kind::Str), ("dataBase64", Kind::Str)], &[("expectedSha256", Kind::Str), ("overwrite", Kind::Bool)])?;
    let (path, base) = path_base(&args);
    let folder = files::open(ctx, PROFILE, PREFIX)?;
    folder.write_base64(&folder.relative_to(&base, &path)?, args["dataBase64"].as_str().unwrap_or_default(), args.get("overwrite") != Some(&json!(false)), expected(&args))?;
    Ok(Value::Null)
}
fn create_file(ctx: &Ctx, params: Value) -> R {
    let args = pick(&params, PATH_BASE, &[])?;
    let (path, base) = path_base(&args);
    let folder = files::open(ctx, PROFILE, PREFIX)?;
    folder.write_text(&folder.relative_to(&base, &path)?, "", false, None)?;
    Ok(Value::Null)
}
fn create_folder(ctx: &Ctx, params: Value) -> R {
    let args = pick(&params, PATH_BASE, &[])?;
    let (path, base) = path_base(&args);
    let folder = files::open(ctx, PROFILE, PREFIX)?;
    folder.mkdir(&folder.relative_to(&base, &path)?)?;
    Ok(Value::Null)
}
fn rename(ctx: &Ctx, params: Value) -> R {
    let args = pick(&params, &[("oldPath", Kind::Str), ("newPath", Kind::Str), ("basePath", Kind::Str)], &[])?;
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
    let (path, base) = path_base(&args);
    let folder = files::open(ctx, PROFILE, PREFIX)?;
    folder.delete(&folder.relative_to(&base, &path)?)?;
    Ok(Value::Null)
}
/// What RightPlace asks the person before an agent's, or another Applet's, [`delete_entry`] runs.
fn check_approval(ctx: &Ctx, params: Value) -> R {
    let refuse = |reason: &str| Ok(json!({ "answer": "refuse", "reason": reason }));
    if params["method"] != "@rightplace/local-folder.delete" {
        return refuse("Local Folder asks for nothing else.");
    }
    let (path, base) = path_base(&pick(&params["params"], PATH_BASE, &[])?);
    let folder = files::open(ctx, PROFILE, PREFIX)?;
    match folder.relative_to(&base, &path) {
        Ok(rel) => Ok(files::ask_delete(&folder, &rel)),
        Err(_) => refuse("The path is not inside this folder."),
    }
}
/// Moves the entry to the system Trash; the Trash is the only way the page removes an entry.
fn trash_entry(ctx: &Ctx, params: Value) -> R {
    let args = pick(&params, PATH_BASE, &[])?;
    let (path, base) = path_base(&args);
    let folder = files::open(ctx, PROFILE, PREFIX)?;
    folder.trash(&folder.relative_to(&base, &path)?)?;
    Ok(Value::Null)
}

/// `z.object({ ... }).passthrough()`: every key is kept; the required ones are checked.
fn passthrough(params: &Value, required: &[(&str, Kind)]) -> Result<Map<String, Value>, MethodError> {
    pick(params, required, &[])?;
    Ok(params.as_object().cloned().unwrap_or_default())
}

fn update_resource(ctx: &Ctx, params: Value) -> R {
    let mut all = passthrough(&params, &[("id", Kind::Str)])?;
    let id = all.remove("id").unwrap_or(Value::Null);
    Ok(ctx.op("resources.update", json!({ "id": id, "patch": Value::Object(all) }))?)
}
/// Shared: `cmd_notify_resource_content_changed`. Isolated:
/// `notifyContentChanged` of `folder-files.ts`, bind, then notify.
fn resource_content_changed(ctx: &Ctx, params: Value) -> R {
    let args = pick(&params, &[("resourceId", Kind::Str)], &[])?;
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
    if let Ok(row) = ctx.op("resources.get", json!({ "id": resource_id })) {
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
        let listed = files::open(ctx, PROFILE, PREFIX).and_then(|folder| {
            let base = to_js_string(&folder_path);
            folder.list("", json!({ "depth": 1 })).map(|entries| Value::Array(entries.iter().map(|e| files::to_fs_entry(&base, e)).collect()))
        });
        match listed {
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
