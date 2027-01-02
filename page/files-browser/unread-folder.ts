// A folder that could not be listed is not an empty one: the page says why it shows nothing.

const words = (error: unknown): string =>
  (error instanceof Error ? error.message : typeof error === "string" ? error : String((error as { message?: unknown } | null)?.message ?? "")).trim();

/** What to say when a folder could not be read, with RightPlace's own reason when it gave one. */
export function unreadFolderText(error: unknown): string {
  const reason = words(error);
  return reason ? `Could not read this folder. ${reason}` : "Could not read this folder.";
}

export type UnreadFolders = Readonly<Record<string, string>>;

/** `unread` after `path` was read, or after it failed with `error`. The same object when nothing changed. */
export function afterReading(unread: UnreadFolders, path: string, error?: { failed: unknown }): UnreadFolders {
  const text = error && unreadFolderText(error.failed);
  if (unread[path] === text) return unread;
  const { [path]: _, ...rest } = unread;
  return text === undefined ? rest : { ...rest, [path]: text };
}
