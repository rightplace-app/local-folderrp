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
use rp_applet_guest::testing::set_realm;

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

/// Answers the reads of one folder; anything that writes fails the test.
fn a_folder(size: std::rc::Rc<std::cell::RefCell<u64>>) {
    set_realm(rp_applet_guest::Realm::Isolated);
    rp_applet_guest::testing::set_op_handler(move |op, params| match (op, params["path"].as_str().unwrap_or_default()) {
        ("resourceFiles.open", _) => Ok(json!({ "rootGrantId": "g" })),
        ("resourceFiles.stat", "a.md") => Ok(json!({ "isDir": false, "size": 3, "modifiedAt": 7 })),
        ("resourceFiles.stat", "old" | "big" | "shut") => Ok(json!({ "isDir": true, "size": 64, "modifiedAt": 9 })),
        ("resourceFiles.stat", _) => Err(("failed".into(), "not there".into())),
        ("localFs.resourceRoot.listEntries", "old") => {
            assert_eq!(params["rootGrantId"], "g");
            Ok(json!([{ "name": "node_modules", "type": "directory", "modifiedAt": 2 }, { "name": ".b", "type": "file", "size": 1, "modifiedAt": 2 }]))
        }
        ("localFs.resourceRoot.listEntries", "old/node_modules") => Ok(json!([{ "name": "c.js", "type": "file", "size": *size.borrow(), "modifiedAt": 2 }])),
        ("localFs.resourceRoot.listEntries", "big") => Ok(Value::Array((0..files::DELETE_MOST).map(|n| json!({ "name": format!("{n}.md"), "type": "file" })).collect())),
        ("localFs.resourceRoot.listEntries", "shut") => Err(("failed".into(), "no access".into())),
        other => panic!("the check only reads: {other:?}"),
    });
}

#[test]
fn a_delete_for_good_names_everything_that_goes() {
    let size = std::rc::Rc::new(std::cell::RefCell::new(5));
    a_folder(size.clone());
    let ask = |method: &str, params: Value| check_approval(&ctx(), json!({ "method": method, "params": params, "caller": { "kind": "agent" } })).unwrap();
    let delete = |path: &str| ask("@rightplace/local-folder.delete", json!({ "path": format!("/d/{path}"), "basePath": "/d" }));
    let file = delete("a.md");
    assert_eq!((file["answer"].as_str(), file["title"].as_str(), &file["items"]), (Some("ask"), Some("Delete \"a.md\""), &json!(["a.md"])));
    assert!(file["warning"].is_string());
    let folder = delete("old");
    assert_eq!(folder["items"], json!(["old", "old/.b", "old/node_modules", "old/node_modules/c.js"]));
    assert_eq!(folder["itemCount"], 4);
    assert_eq!(delete("old")["state"], folder["state"]);
    *size.borrow_mut() = 6;
    assert_ne!(delete("old")["state"], folder["state"], "a change deep below stops the delete");
    for refused in [delete(""), delete("../x"), delete("none.md"), delete("big"), delete("shut"), ask("@rightplace/local-folder.rename", json!({}))] {
        assert_eq!(refused["answer"], "refuse");
    }
}
