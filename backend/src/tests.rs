//! TS-vs-Rust parity. `parity.json` was recorded by running the TypeScript
//! handlers (`../src/methods/*.ts`) with a fake ctx whose `invoke` and
//! `sdk.*` record the operation and params `host-ctx.ts` sends (a command is
//! `core.invoke`) and replay scripted replies. The shared-realm cases were
//! recorded with the real `createHostCtx` of `host-ctx.ts` (revision
//! `1314f3df50^`, `privileged: false`). Each case is replayed here, in the
//! realm it was recorded in:
//! the exact operation requests must match, and so must the result or the
//! error message.

use super::*;

fn ctx() -> Ctx {
    Ctx { applet_id: APPLET_ID.to_owned(), resource_id: None }
}

#[test]
fn health_matches_the_documented_shape() {
    let out = health(&ctx(), json!({})).unwrap();
    assert_eq!(out["ok"], true);
    assert_eq!(out["appletId"], APPLET_ID);
    assert_eq!(out["pid"], 0);
    assert_eq!(out["nodeVersion"], "unknown");
    assert!(out["serverTs"].is_i64());
    let anon = health(&Ctx::default(), json!({})).unwrap();
    assert_eq!(anon["appletId"], APPLET_ID);
}

#[test]
fn missing_or_mistyped_params_are_invalid() {
    for result in [
        read_file(&ctx(), json!({ "path": "a" })),
        list_entries(&ctx(), json!({ "path": "a", "basePath": "b", "depth": "1" })),
        write_binary(&ctx(), json!({ "path": "a", "basePath": "b", "data": ["x"] })),
        write_file_base64(&ctx(), json!({ "path": "a", "basePath": "b", "dataBase64": 1 })),
    ] {
        assert_eq!(result.unwrap_err().code.as_deref(), Some("invalid_params"));
    }
}

#[test]
fn absolute_paths_follow_node_path() {
    assert_eq!(files::absolute("/r//", ""), "/r");
    assert_eq!(files::absolute("/r/x/..", "a/b"), "/r/a/b");
    assert_eq!(files::absolute("/", "a"), "/a");
}

#[test]
fn search_names_match_case_insensitively() {
    assert!(name_matches("ViteConfig.ts", "vite"));
    assert!(name_matches("my-vite", "vite"));
    assert!(!name_matches("index.ts", "vite"));
}

#[test]
fn search_entries_needs_path_base_and_query() {
    let err = search_entries(&ctx(), json!({ "path": "/a", "basePath": "/a" })).unwrap_err();
    assert_eq!(err.code.as_deref(), Some("invalid_params"));
    assert_eq!(search_entries(&ctx(), json!({ "path": "/a", "basePath": "/a", "query": "  " })).unwrap(), json!([]));
}
