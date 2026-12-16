// Pure host-sidebar model builder and action dispatch for Local Folder.
// The page keeps all folder logic; this module only maps current state to the
// general sidebar model and routes the host's actions back to existing handlers.
import type { SidebarAction, SidebarBlock, SidebarItem, SidebarModel, SidebarToolbarItem } from "@rightplace/applet-sdk/v2";
import { filterFoldersOnly, findNodeById, type FavouriteItem, type FileNode } from "@rightplace/file-navigator";
import type { ContextMenuItem } from "@rightplace/ui";

export type LocalFolderSidebarMode = "nav" | "search" | "favourites";

export interface LocalFolderSidebarSearchState {
  results: FileNode[] | null;
  loading: boolean;
  error: string | null;
}

export interface BuildLocalFolderSidebarModelInput {
  sidebarMode: LocalFolderSidebarMode;
  sidebarQuery: string;
  search: LocalFolderSidebarSearchState;
  rootPath: string;
  tree: FileNode[];
  folderSelected: string[];
  expanded: string[];
  loadingIds: ReadonlySet<string>;
  activeFolderId: string | null;
  favourites: FavouriteItem[];
  missingFavouriteIds: ReadonlySet<string>;
  favouriteSelection: string[];
  renamingId: string | null;
}

/** The folder part of a path id, `/` or `\` separated (copied from file-navigator). */
function parentPath(id: string): string {
  const i = Math.max(id.lastIndexOf("/"), id.lastIndexOf("\\"));
  return i > 0 ? id.slice(0, i) : "";
}

/** `path` shown below `root` (without it), or the whole path when it is elsewhere (copied from file-navigator). */
function pathBelow(path: string, root: string): string {
  if (!root || !path.startsWith(root)) return path;
  return path.slice(root.length).replace(/^[/\\]+/, "");
}

function mapFolderTree(nodes: FileNode[]): SidebarItem[] {
  return nodes.map((node) => ({
    id: node.id,
    label: node.name,
    kind: "group" as const,
    ...(node.children !== undefined ? { children: mapFolderTree(node.children) } : {}),
  }));
}

export function buildLocalFolderSidebarModel(input: BuildLocalFolderSidebarModelInput): SidebarModel {
  const toolbarItems: SidebarToolbarItem[] = [
    {
      type: "segmented",
      id: "mode",
      label: "Sidebar",
      value: input.sidebarMode,
      options: [
        { id: "nav", label: "File explorer", icon: "FolderTree" },
        { id: "search", label: "Search files", icon: "Search" },
        { id: "favourites", label: "Favourites", icon: "Star" },
      ],
    },
    { type: "separator" },
    {
      type: "button",
      id: "refresh",
      icon: "RefreshCw",
      label: "Refresh",
      disabled: input.loadingIds.has(input.activeFolderId ?? input.rootPath),
    },
  ];

  let search: { placeholder?: string; query?: string; results?: SidebarItem[] | null } | undefined;
  let notice: SidebarModel["notice"] | undefined;
  let body: SidebarBlock[];

  if (input.sidebarMode === "search") {
    const results = input.sidebarQuery.length === 0 || !input.search.results
      ? null
      : input.search.results.map((node): SidebarItem => {
        const location = pathBelow(parentPath(node.id), input.rootPath);
        return {
          id: node.id,
          label: node.name,
          ...(location ? { description: location } : {}),
          icon: node.type === "folder" ? "Folder" : "File",
        };
      });
    search = { placeholder: "Search", query: input.sidebarQuery, results };
    if (input.search.loading) notice = { text: "Searching…" };
    else if (input.search.error) notice = { text: input.search.error };
    else if (Array.isArray(input.search.results) && input.search.results.length === 0 && input.sidebarQuery.length > 0) {
      notice = { text: "No matches" };
    }
    body = [];
  } else if (input.sidebarMode === "favourites") {
    if (input.favourites.length === 0) {
      body = [{ type: "empty", id: "noFavourites", text: "No favourites yet" }];
    } else {
      body = [{
        type: "list",
        id: "favourites",
        selected: input.favouriteSelection,
        multiSelect: true,
        items: input.favourites.map((item): SidebarItem => ({
          id: item.id,
          label: item.name,
          icon: item.type === "folder" ? "Folder" : "File",
          muted: input.missingFavouriteIds.has(item.id),
        })),
      }];
    }
  } else {
    body = [{
      type: "tree",
      id: "folders",
      items: mapFolderTree(filterFoldersOnly(input.tree)),
      selected: input.folderSelected,
      expanded: input.expanded,
      loading: [...input.loadingIds],
      multiSelect: false,
      draggable: false,
      flyout: true,
    }];
  }

  return {
    toolbar: {
      ...(search ? { search } : {}),
      items: toolbarItems,
    },
    ...(notice ? { notice } : {}),
    density: "compact",
    body,
    ...(input.renamingId ? { editing: { blockId: "folders", kind: "rename" as const, id: input.renamingId } } : {}),
  };
}

export interface LocalFolderSidebarHandlers {
  setSidebarMode(mode: LocalFolderSidebarMode): void;
  setSidebarQuery(query: string): void;
  handleRefreshNav(): void;
  setFolderSelected(ids: string[]): void;
  setActiveFolder(node: FileNode | null): void;
  loadChildren(id: string): void;
  setExpanded(expanded: string[]): void;
  handleSearchResultSelect(node: FileNode): void;
  setFavouriteSelection(ids: string[]): void;
  handleNavigateToFavourite(item: FavouriteItem): void;
  removeFavourites(ids: string[]): void;
  buildNodeMenuItems(node: FileNode): ContextMenuItem[];
  buildEmptyMenuItems(): ContextMenuItem[];
  handleRename(id: string, name: string): void;
  setRenamingId(id: string | null): void;
}

export interface LocalFolderSidebarDispatchContext {
  data: FileNode[];
  searchResults: FileNode[] | null;
  favourites: FavouriteItem[];
  missingFavouriteIds: ReadonlySet<string>;
  handlers: LocalFolderSidebarHandlers;
  presentMenu(token: string, items: ContextMenuItem[]): void;
}

export function dispatchLocalFolderSidebarAction(
  action: SidebarAction,
  context: LocalFolderSidebarDispatchContext,
): void {
  const { handlers } = context;
  switch (action.type) {
    case "toolbar":
      if (action.id === "mode") {
        if (action.value === "nav" || action.value === "search" || action.value === "favourites") {
          handlers.setSidebarMode(action.value);
          if (action.value !== "search") handlers.setSidebarQuery("");
        }
      } else if (action.id === "refresh") {
        handlers.handleRefreshNav();
      }
      return;
    case "search":
      handlers.setSidebarQuery(action.query);
      return;
    case "select":
      if (action.blockId === "folders") {
        const node = findNodeById(context.data, action.id);
        if (!node) return;
        handlers.setFolderSelected(action.ids);
        handlers.setActiveFolder(node);
        handlers.loadChildren(node.id);
        return;
      }
      if (action.blockId === "search") {
        const node = context.searchResults?.find((result) => result.id === action.id);
        if (node) handlers.handleSearchResultSelect(node);
        return;
      }
      if (action.blockId === "favourites") {
        handlers.setFavouriteSelection(action.ids);
        if (!action.modified) {
          const item = context.favourites.find((favourite) => favourite.id === action.id);
          if (item && !context.missingFavouriteIds.has(item.id)) handlers.handleNavigateToFavourite(item);
        }
      }
      return;
    case "expand":
      handlers.setExpanded(action.expanded);
      return;
    case "loadChildren":
      handlers.loadChildren(action.id);
      return;
    case "contextMenu":
      if (action.blockId === "folders") {
        if (action.id === null) {
          context.presentMenu(action.token, handlers.buildEmptyMenuItems());
        } else {
          const node = findNodeById(context.data, action.id);
          if (node) context.presentMenu(action.token, handlers.buildNodeMenuItems(node));
        }
        return;
      }
      if (action.blockId === "favourites") {
        const ids = action.ids.length > 0 ? action.ids : (action.id ? [action.id] : []);
        if (ids.length === 0) return;
        const label = ids.length > 1 ? `Remove ${ids.length} from Favourites` : "Remove from Favourites";
        context.presentMenu(action.token, [{
          label,
          onAction: () => handlers.removeFavourites(ids),
        }]);
      }
      return;
    case "rename":
      handlers.handleRename(action.id, action.name);
      return;
    case "editCancel":
      handlers.setRenamingId(null);
      return;
    default:
      return;
  }
}
