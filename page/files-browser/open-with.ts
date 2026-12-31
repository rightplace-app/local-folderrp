// What opens a file: the kinds of file, the ways to open each, and the person's choice per kind.
// Local Folder shows no file itself: a RightPlace tool opens it, and where there is none, another app
// (docs/proposals/2026-12-30-open-files-with.md in rightplace-project).

export type FileKind = "markdown" | "web" | "code" | "picture" | "pdf" | "other";

export const FILE_KINDS: ReadonlyArray<{ kind: FileKind; label: string; extensions: readonly string[] }> = [
  { kind: "markdown", label: "Markdown", extensions: ["md", "markdown"] },
  { kind: "web", label: "Web pages", extensions: ["html", "htm"] },
  {
    kind: "code",
    label: "Code and text",
    extensions: [
      "txt", "ts", "tsx", "js", "jsx", "json", "css", "scss", "py", "rs", "go", "php", "rb", "java", "c", "cpp", "h", "hpp",
      "swift", "kt", "lua", "r", "sql", "sh", "bash", "yaml", "yml", "xml", "toml", "ini", "cfg", "conf", "csv", "tsv", "log", "env",
      "gitignore", "dockerignore", "makefile", "cmake", "gradle",
    ],
  },
  { kind: "picture", label: "Pictures", extensions: ["png", "jpg", "jpeg", "webp", "gif", "bmp", "ico", "svg", "avif"] },
  { kind: "pdf", label: "PDF", extensions: ["pdf"] },
  { kind: "other", label: "Everything else", extensions: [] },
];

export function extensionOf(name: string): string {
  return name.split(".").pop()?.toLowerCase() ?? "";
}

export function kindOf(name: string): FileKind {
  const extension = extensionOf(name);
  return FILE_KINDS.find((entry) => entry.extensions.includes(extension))?.kind ?? "other";
}

/** Files the computer's own app shows and does not run. Everything not named here may be a program. */
const SHOWN = new Set([
  "pdf", "png", "jpg", "jpeg", "webp", "gif", "bmp", "ico", "svg", "avif", "heic", "heif", "tif", "tiff", "raw", "dng", "cr2", "nef", "arw",
  "txt", "md", "markdown", "html", "htm", "json", "css", "scss", "ts", "tsx", "jsx", "rs", "go", "java", "c", "cpp", "h", "hpp", "swift",
  "kt", "sql", "yaml", "yml", "xml", "toml", "ini", "cfg", "conf", "csv", "tsv", "log", "env", "gitignore", "dockerignore", "cmake", "gradle",
  "rtf", "doc", "docx", "xls", "xlsx", "ppt", "pptx", "odt", "ods", "odp", "pages", "numbers", "key", "epub", "ics", "vcf", "eml",
  "mp3", "wav", "m4a", "aac", "flac", "ogg", "opus", "aif", "aiff", "mid", "midi", "mp4", "mov", "m4v", "webm", "mkv", "avi", "mpg", "mpeg", "srt", "vtt",
  "psd", "ai", "eps", "indd", "sketch", "fig", "xd", "afphoto", "afdesign", "afpub", "blend", "obj", "stl", "glb", "gltf", "step", "dwg", "dxf",
  "ttf", "otf", "woff", "woff2", "zip", "gz", "tgz", "tar", "bz2", "xz", "7z", "rar",
]);
const TEXTS_BY_NAME = new Set(["makefile", "dockerfile", "license", "readme", "changelog"]);

/** Whether the computer's own app for the file may run or install it instead of showing it. */
export function mayRun(name: string): boolean {
  const plain = name.replace(/[. ]+$/, "").toLowerCase();
  const dot = plain.lastIndexOf(".");
  // Without a dot the name says nothing: a file named "pdf" or "go" may be a program.
  return dot < 0 ? !TEXTS_BY_NAME.has(plain) : !SHOWN.has(plain.slice(dot + 1));
}

/** `tool:<Applet id>`, `app:<name>` of an app on this computer, or one of the two ways that name neither. */
export type Opener = "code" | "default-app" | `tool:${string}` | `app:${string}`;

export interface FileTool {
  appletId: string;
  label: string;
}

/** An app on this computer that Settings > "Open with other apps" offers. */
export interface SystemApp {
  name: string;
  group: "code" | "image";
}

export interface OpenerChoice {
  opener: Opener;
  label: string;
}

const CODE: OpenerChoice = { opener: "code", label: "Code" };
const DEFAULT_APP: OpenerChoice = { opener: "default-app", label: "Default app" };

/** Code is one of the ways above: it opens the folder's own Code Resource, or the one file. */
export const CODE_APPLET = "@rightplace/code";
const DOCS = "@rightplace/docs";
const IMAGE_EDITOR = "@rightplace/image-editor";
/** The tools for files known here. `workspaces.listFileTools` adds the others: a tool is in its list only
 *  once its own manifest says what it opens. */
const KNOWN_TOOLS: Partial<Record<FileKind, FileTool[]>> = {
  markdown: [{ appletId: DOCS, label: "Docs" }],
  web: [{ appletId: DOCS, label: "Docs" }],
  picture: [{ appletId: IMAGE_EDITOR, label: "Image Editor" }],
};
/** The tool a kind opens in until the person chooses. */
const FIRST_TOOL: Partial<Record<FileKind, string>> = { markdown: DOCS, web: DOCS, picture: IMAGE_EDITOR };

/**
 * The ways to open a file of `kind`, the usual one first: the tools, the person's own apps (Settings >
 * "Open with other apps"), then the app the computer uses. `tools` is what
 * RightPlace says opens it, beside the ones known here; null on a RightPlace that cannot say. `missing`: tools found not to be there.
 */
export function openersFor(
  kind: FileKind,
  tools: readonly FileTool[] | null,
  { apps = [], missing = [] }: { apps?: readonly SystemApp[]; missing?: readonly string[] } = {},
): OpenerChoice[] {
  const listed = (tools ?? []).filter((tool) => tool.appletId !== CODE_APPLET);
  const known = [...listed, ...(KNOWN_TOOLS[kind] ?? []).filter((tool) => !listed.some((entry) => entry.appletId === tool.appletId))]
    .filter((tool) => !missing.includes(tool.appletId));
  const first = FIRST_TOOL[kind];
  const ordered = [...known].sort((a, b) => Number(b.appletId === first) - Number(a.appletId === first));
  const choices: OpenerChoice[] = ordered.map((tool) => ({ opener: `tool:${tool.appletId}` as const, label: tool.label }));
  const text = kind === "markdown" || kind === "web" || kind === "code";
  if (text && !missing.includes(CODE_APPLET)) choices.splice(kind === "code" ? 0 : choices.length, 0, CODE);
  const group = text ? "code" : kind === "picture" ? "image" : null;
  for (const app of apps) if (app.group === group) choices.push({ opener: `app:${app.name}`, label: app.name });
  return [...choices, DEFAULT_APP];
}

/** The ways for one file: RightPlace hands no hidden file, and none in a hidden folder, to another app. */
export function openersForFile(path: string, openers: readonly OpenerChoice[]): OpenerChoice[] {
  const hidden = path.split(/[\\/]/).some((part) => part.startsWith("."));
  return hidden ? openers.filter((entry) => !entry.opener.startsWith("app:")) : [...openers];
}

export type OpenWithChoices = Partial<Record<FileKind, Opener>>;

/** The way a double-click opens `kind`. `gone`: the person's choice is not there any more. */
export function usualOpener(kind: FileKind, choices: OpenWithChoices, openers: readonly OpenerChoice[]): { choice: OpenerChoice; gone: boolean } {
  const wanted = choices[kind];
  const found = wanted && openers.find((entry) => entry.opener === wanted);
  return { choice: found || openers[0], gone: !!wanted && !found };
}

/** What a tool is given: the file, and the Applet and Resource that hold its folder. */
export function fileSeed(resourceId: string, folder: string, node: { id: string; name: string }) {
  return { file: { appletId: "@rightplace/local-folder", resourceId, folder, path: node.id, name: node.name } };
}
