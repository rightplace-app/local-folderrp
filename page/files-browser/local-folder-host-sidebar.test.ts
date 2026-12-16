import { describe, expect, it, vi } from "vitest";
import type { FileNode } from "@rightplace/file-navigator";
import type { ContextMenuItem } from "@rightplace/ui";
import {
  buildLocalFolderSidebarModel,
  dispatchLocalFolderSidebarAction,
  type LocalFolderSidebarHandlers,
} from "./local-folder-host-sidebar.js";

const tree: FileNode[] = [
  { id: "/root/docs", name: "docs", type: "folder", children: [
    { id: "/root/docs/readme.md", name: "readme.md", type: "file" },
    { id: "/root/docs/sub", name: "sub", type: "folder" },
  ] },
  { id: "/root/empty", name: "empty", type: "folder" },
];

function baseInput(overrides: Record<string, unknown> = {}) {
  return {
    sidebarMode: "nav" as const,
    sidebarQuery: "",
    search: { results: null, loading: false, error: null },
    rootPath: "/root",
    tree,
    folderSelected: ["/root/docs"],
    expanded: ["/root"],
    loadingIds: new Set<string>(),
    activeFolderId: "/root/docs",
    favourites: [],
    missingFavouriteIds: new Set<string>(),
    favouriteSelection: [],
    renamingId: null,
    ...overrides,
  };
}

describe("buildLocalFolderSidebarModel", () => {
  it("builds only the folder tree in nav mode and maps selection and loading", () => {
    const model = buildLocalFolderSidebarModel(baseInput({
      loadingIds: new Set(["/root/docs"]),
      renamingId: "/root/docs/sub",
    }));
    expect(model.toolbar?.items).toEqual([
      { type: "segmented", id: "mode", label: "Sidebar", value: "nav", options: [
        { id: "nav", label: "File explorer", icon: "FolderTree" },
        { id: "search", label: "Search files", icon: "Search" },
        { id: "favourites", label: "Favourites", icon: "Star" },
      ] },
      { type: "separator" },
      { type: "button", id: "refresh", icon: "RefreshCw", label: "Refresh", disabled: true },
    ]);
    expect(model.toolbar?.search).toBeUndefined();
    expect(model.body).toEqual([{
      type: "tree",
      id: "folders",
      items: [{ id: "/root/docs", label: "docs", kind: "group", children: [
        { id: "/root/docs/sub", label: "sub", kind: "group" },
      ] }, { id: "/root/empty", label: "empty", kind: "group" }],
      selected: ["/root/docs"],
      expanded: ["/root"],
      loading: ["/root/docs"],
      multiSelect: false,
      draggable: false,
      flyout: true,
    }]);
    expect(model.editing).toEqual({ blockId: "folders", kind: "rename", id: "/root/docs/sub" });
  });

  it("switches to search mode with results and locations", () => {
    const model = buildLocalFolderSidebarModel(baseInput({
      sidebarMode: "search",
      sidebarQuery: "read",
      search: {
        results: [
          { id: "/root/docs/readme.md", name: "readme.md", type: "file" },
          { id: "/root/docs/sub", name: "sub", type: "folder" },
        ],
        loading: false,
        error: null,
      },
    }));
    expect(model.toolbar?.search).toEqual({
      placeholder: "Search",
      query: "read",
      results: [
        { id: "/root/docs/readme.md", label: "readme.md", description: "docs", icon: "File" },
        { id: "/root/docs/sub", label: "sub", description: "docs", icon: "Folder" },
      ],
    });
    expect(model.body).toEqual([]);
    expect(model.notice).toBeUndefined();
  });

  it("shows search loading, error and empty states in the notice", () => {
    const loading = buildLocalFolderSidebarModel(baseInput({
      sidebarMode: "search", sidebarQuery: "x",
      search: { results: null, loading: true, error: null },
    }));
    expect(loading.notice).toEqual({ text: "Searching…" });
    expect(loading.toolbar?.search?.results).toBeNull();
    const error = buildLocalFolderSidebarModel(baseInput({
      sidebarMode: "search", sidebarQuery: "x",
      search: { results: null, loading: false, error: "search failed" },
    }));
    expect(error.notice).toEqual({ text: "search failed" });
    const empty = buildLocalFolderSidebarModel(baseInput({
      sidebarMode: "search", sidebarQuery: "x",
      search: { results: [], loading: false, error: null },
    }));
    expect(empty.notice).toEqual({ text: "No matches" });
    expect(empty.toolbar?.search?.results).toEqual([]);
  });

  it("maps favourites in list mode, muted when missing, and the empty state", () => {
    const model = buildLocalFolderSidebarModel(baseInput({
      sidebarMode: "favourites",
      favourites: [
        { id: "/root/docs", name: "docs", type: "folder" },
        { id: "/root/gone.txt", name: "gone.txt", type: "file" },
      ],
      missingFavouriteIds: new Set(["/root/gone.txt"]),
      favouriteSelection: ["/root/docs"],
    }));
    expect(model.body).toEqual([{
      type: "list",
      id: "favourites",
      selected: ["/root/docs"],
      multiSelect: true,
      items: [
        { id: "/root/docs", label: "docs", icon: "Folder", muted: false },
        { id: "/root/gone.txt", label: "gone.txt", icon: "File", muted: true },
      ],
    }]);
    const empty = buildLocalFolderSidebarModel(baseInput({ sidebarMode: "favourites" }));
    expect(empty.body).toEqual([{ type: "empty", id: "noFavourites", text: "No favourites yet" }]);
    expect(model.toolbar?.search).toBeUndefined();
  });
});

function fakeHandlers() {
  const menuItems: ContextMenuItem[] = [{ label: "Rename", onAction: () => {} }];
  const handlers: LocalFolderSidebarHandlers = {
    setSidebarMode: vi.fn(),
    setSidebarQuery: vi.fn(),
    handleRefreshNav: vi.fn(),
    setFolderSelected: vi.fn(),
    setActiveFolder: vi.fn(),
    loadChildren: vi.fn(),
    setExpanded: vi.fn(),
    handleSearchResultSelect: vi.fn(),
    setFavouriteSelection: vi.fn(),
    handleNavigateToFavourite: vi.fn(),
    removeFavourites: vi.fn(),
    buildNodeMenuItems: vi.fn(() => menuItems),
    buildEmptyMenuItems: vi.fn(() => [{ label: "New Folder", onAction: () => {} }]),
    handleRename: vi.fn(),
    setRenamingId: vi.fn(),
  };
  const presentMenu = vi.fn();
  const context = {
    data: tree,
    searchResults: [{ id: "/root/docs/readme.md", name: "readme.md", type: "file" as const }],
    favourites: [
      { id: "/root/docs", name: "docs", type: "folder" as const },
      { id: "/root/gone.txt", name: "gone.txt", type: "file" as const },
    ],
    missingFavouriteIds: new Set(["/root/gone.txt"]),
    handlers,
    presentMenu,
  };
  return { handlers, context, presentMenu, menuItems };
}

describe("dispatchLocalFolderSidebarAction", () => {
  it("handles mode switches, refresh and search", () => {
    const { handlers, context } = fakeHandlers();
    dispatchLocalFolderSidebarAction({ type: "toolbar", id: "mode", value: "search" }, context);
    expect(handlers.setSidebarMode).toHaveBeenCalledWith("search");
    expect(handlers.setSidebarQuery).not.toHaveBeenCalled();
    dispatchLocalFolderSidebarAction({ type: "toolbar", id: "mode", value: "nav" }, context);
    expect(handlers.setSidebarMode).toHaveBeenLastCalledWith("nav");
    expect(handlers.setSidebarQuery).toHaveBeenCalledWith("");
    dispatchLocalFolderSidebarAction({ type: "toolbar", id: "refresh" }, context);
    expect(handlers.handleRefreshNav).toHaveBeenCalledOnce();
    dispatchLocalFolderSidebarAction({ type: "search", query: "abc" }, context);
    expect(handlers.setSidebarQuery).toHaveBeenLastCalledWith("abc");
  });

  it("selects folders, search results and favourites", () => {
    const { handlers, context } = fakeHandlers();
    dispatchLocalFolderSidebarAction({ type: "select", blockId: "folders", id: "/root/docs", ids: ["/root/docs"], modified: false }, context);
    expect(handlers.setFolderSelected).toHaveBeenCalledWith(["/root/docs"]);
    expect(handlers.setActiveFolder).toHaveBeenCalledWith(tree[0]);
    expect(handlers.loadChildren).toHaveBeenCalledWith("/root/docs");

    dispatchLocalFolderSidebarAction({ type: "select", blockId: "search", id: "/root/docs/readme.md", ids: ["/root/docs/readme.md"], modified: false }, context);
    expect(handlers.handleSearchResultSelect).toHaveBeenCalledWith({ id: "/root/docs/readme.md", name: "readme.md", type: "file" });

    dispatchLocalFolderSidebarAction({ type: "select", blockId: "favourites", id: "/root/docs", ids: ["/root/docs"], modified: false }, context);
    expect(handlers.setFavouriteSelection).toHaveBeenCalledWith(["/root/docs"]);
    expect(handlers.handleNavigateToFavourite).toHaveBeenCalledWith({ id: "/root/docs", name: "docs", type: "folder" });

    vi.mocked(handlers.handleNavigateToFavourite).mockClear();
    dispatchLocalFolderSidebarAction({ type: "select", blockId: "favourites", id: "/root/gone.txt", ids: ["/root/gone.txt"], modified: false }, context);
    expect(handlers.handleNavigateToFavourite).not.toHaveBeenCalled();
    dispatchLocalFolderSidebarAction({ type: "select", blockId: "favourites", id: "/root/docs", ids: ["/root/docs", "/root/gone.txt"], modified: true }, context);
    expect(handlers.handleNavigateToFavourite).not.toHaveBeenCalled();
  });

  it("handles expand, loadChildren, rename and cancel", () => {
    const { handlers, context } = fakeHandlers();
    dispatchLocalFolderSidebarAction({ type: "expand", blockId: "folders", expanded: ["/root"] }, context);
    expect(handlers.setExpanded).toHaveBeenCalledWith(["/root"]);
    dispatchLocalFolderSidebarAction({ type: "loadChildren", blockId: "folders", id: "/root/docs" }, context);
    expect(handlers.loadChildren).toHaveBeenCalledWith("/root/docs");
    dispatchLocalFolderSidebarAction({ type: "rename", blockId: "folders", id: "/root/docs", name: "renamed" }, context);
    expect(handlers.handleRename).toHaveBeenCalledWith("/root/docs", "renamed");
    dispatchLocalFolderSidebarAction({ type: "editCancel" }, context);
    expect(handlers.setRenamingId).toHaveBeenCalledWith(null);
  });

  it("presents folder menus and the favourites remove menu", () => {
    const { handlers, context, presentMenu, menuItems } = fakeHandlers();
    dispatchLocalFolderSidebarAction({ type: "contextMenu", token: "t1", blockId: "folders", id: "/root/docs", ids: ["/root/docs"] }, context);
    expect(handlers.buildNodeMenuItems).toHaveBeenCalledWith(tree[0]);
    expect(presentMenu).toHaveBeenCalledWith("t1", menuItems);
    dispatchLocalFolderSidebarAction({ type: "contextMenu", token: "t2", blockId: "folders", id: null, ids: [] }, context);
    expect(presentMenu).toHaveBeenLastCalledWith("t2", [{ label: "New Folder", onAction: expect.any(Function) }]);

    dispatchLocalFolderSidebarAction({ type: "contextMenu", token: "t3", blockId: "favourites", id: "/root/docs", ids: ["/root/docs"] }, context);
    let menu = presentMenu.mock.calls.at(-1)![1] as ContextMenuItem[];
    expect(menu[0].label).toBe("Remove from Favourites");
    menu[0].onAction!();
    expect(handlers.removeFavourites).toHaveBeenCalledWith(["/root/docs"]);

    presentMenu.mockClear();
    dispatchLocalFolderSidebarAction({ type: "contextMenu", token: "t4", blockId: "favourites", id: "/root/docs", ids: ["/root/docs", "/root/gone.txt"] }, context);
    menu = presentMenu.mock.calls.at(-1)![1] as ContextMenuItem[];
    expect(menu[0].label).toBe("Remove 2 from Favourites");
    menu[0].onAction!();
    expect(handlers.removeFavourites).toHaveBeenLastCalledWith(["/root/docs", "/root/gone.txt"]);
  });
});

describe("buildLocalFolderSidebarModel density", () => {
  it("requests compact row height for the host sidebar", () => {
    expect(buildLocalFolderSidebarModel(baseInput()).density).toBe("compact");
  });
});
