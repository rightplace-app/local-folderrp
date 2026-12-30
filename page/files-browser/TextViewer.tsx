// A text file of the folder, shown in place of the files: Markdown as a document, everything else as
// code. It is for reading; a tool edits.

import { useEffect, useState, type ComponentType } from "react";
import type { AppletCtx } from "@rightplace/applet-sdk/v2";
import { Button, SegmentedToggle } from "@rightplace/ui";
import type { CodeEditorProps } from "@rightplace/code-editor";
import type { LiveMarkdownEditorProps } from "@rightplace/markdown-editor";
import { ArrowLeft, Code, ExternalLink, FileText } from "lucide-react";

import type { LocalFolderDataSource } from "../adapter/index.js";
import { pathDirname } from "../host-stubs/path-utils.js";
import { urlPathBelow } from "./file-address.js";
import { extensionOf, kindOf } from "./open-with.js";

const LANGUAGES: Record<string, string> = {
  ts: "typescript", tsx: "typescript", js: "javascript", jsx: "javascript", py: "python", rs: "rust", rb: "ruby", kt: "kotlin",
  h: "cpp", hpp: "cpp", c: "c", cpp: "cpp", sh: "shell", bash: "shell", yml: "yaml", yaml: "yaml", md: "markdown", markdown: "markdown",
  htm: "html", html: "html", svg: "xml", toml: "ini", cfg: "ini", conf: "ini", ini: "ini", env: "ini",
  txt: "plaintext", log: "plaintext", csv: "plaintext", tsv: "plaintext", gitignore: "plaintext", dockerignore: "plaintext",
};

// Closing the code view ends work the editor still had running; it reports that as a rejection named
// "Canceled". It is no error, and the page's error line must not show it (capture: before the others hear it).
if (typeof window !== "undefined") {
  window.addEventListener("unhandledrejection", (event) => {
    const reason = event.reason as { name?: unknown; message?: unknown } | null | undefined;
    if (reason?.name !== "Canceled" && reason?.message !== "Canceled") return;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);
}

/** A note's leading `---` block of properties is not part of the document it shows. */
export function withoutFrontmatter(markdown: string): string {
  const block = /^\uFEFF?---[ \t]*\r?\n((?:[^\n]*\n)*?)(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/.exec(markdown);
  // Two rules around a paragraph are not properties: each of those lines is `key: value`, a list item, a comment or blank.
  if (!block || !block[1].split(/\r?\n/).every((line) => /^(?:\s*|\s*#.*|[^\s:#-][^:]*:.*|\s*-(?:\s.*)?|\s+.*)$/.test(line))) return markdown;
  return markdown.slice(block[0].length).replace(/^(?:[ \t]*\r?\n)+/, "");
}

interface Views {
  CodeEditor?: ComponentType<CodeEditorProps>;
  Markdown?: ComponentType<LiveMarkdownEditorProps>;
}

function useDark(): boolean {
  const read = () => document.documentElement.classList.contains("dark");
  const [dark, setDark] = useState(read);
  useEffect(() => {
    const observer = new MutationObserver(() => setDark(read()));
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    return () => observer.disconnect();
  }, []);
  return dark;
}

export default function TextViewer({ ctx, adapter, folder, path, name, onOpenExternal, onClose }: {
  ctx: AppletCtx;
  adapter: LocalFolderDataSource;
  folder: string;
  path: string;
  name: string;
  onOpenExternal: () => void;
  onClose: () => void;
}) {
  const markdown = kindOf(name) === "markdown";
  const [as, setAs] = useState<"document" | "text">("document");
  const showMarkdown = markdown && as === "document";
  const [text, setText] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [views, setViews] = useState<Views>({});
  const [address, setAddress] = useState<string | null>(null);
  const dark = useDark();

  useEffect(() => {
    let live = true;
    const read = () => adapter.readFile({ path, basePath: folder }).then(
      (file) => {
        if (!live) return;
        const content = typeof file === "string" ? file : file.content;
        setText(content);
        setFailed(null);
      },
      (error) => {
        if (!live) return;
        console.warn("[local-folder] the file could not be read:", error);
        setFailed("This file cannot be shown as text. Open it externally.");
      },
    );
    void read();
    // Reading only: what another program or an agent writes shows here.
    const timer = window.setInterval(() => { if (!document.hidden) void read(); }, 4000);
    return () => { live = false; window.clearInterval(timer); };
  }, [adapter, folder, path]);

  useEffect(() => {
    let live = true;
    const load = showMarkdown
      ? import("@rightplace/markdown-editor").then((kit) => ({ Markdown: kit.LiveMarkdownEditor as Views["Markdown"] }))
      : import("@rightplace/code-editor").then((kit) => ({ CodeEditor: kit.CodeEditor as Views["CodeEditor"] }));
    load.then((loaded) => { if (live) setViews((now) => ({ ...now, ...loaded })); }, (error) => {
      if (!live) return;
      console.warn("[local-folder] the view could not be loaded:", error);
      setFailed("This file cannot be shown here. Open it externally.");
    });
    return () => { live = false; };
  }, [showMarkdown]);

  // The pictures a Markdown file names, when they are in this folder.
  useEffect(() => {
    if (!markdown) return;
    let live = true;
    void Promise.resolve(ctx.sdk.fileUrls?.base()).then((base) => { if (live && base) setAddress(base.baseUrl.replace(/\/$/, "")); }, () => {});
    return () => { live = false; };
  }, [ctx, markdown]);
  const pictureAddress = (source: string): string => {
    if (!address || /^[a-z][a-z0-9+.-]*:|^\/\//i.test(source)) return source;
    let plain = source.split(/[?#]/, 1)[0];
    try { plain = decodeURIComponent(plain); } catch { /* A name with a bare %. */ }
    const parts = (plain.startsWith("/") ? `${folder}${plain}` : `${pathDirname(path)}/${plain}`).replace(/\\/g, "/").split("/");
    const whole: string[] = [];
    for (const part of parts) {
      if (part === "..") whole.pop();
      else if (part !== ".") whole.push(part);
    }
    const below = urlPathBelow(folder, whole.join("/"));
    return below ? `${address}/${below}` : source;
  };

  const { CodeEditor, Markdown } = views;
  return (
    <div className="comp-local-folder-text absolute inset-0 z-40 flex flex-col bg-background">
      <div className="comp-local-folder-text__toolbar flex shrink-0 items-center gap-2 border-b border-border px-3" style={{ height: "var(--toolbar-height)" }}>
        <Button variant="ghost" size="icon" className="comp-local-folder-text__back size-7 shrink-0" onClick={onClose} title="Back to files">
          <ArrowLeft size={15} />
        </Button>
        <span className="comp-local-folder-text__name min-w-0 flex-1 truncate opacity-70">{name}</span>
        {markdown && (
          <SegmentedToggle<"document" | "text"> aria-label="Show as" className="comp-local-folder-text__switch" value={as} onChange={setAs}
            options={[
              { value: "document", label: <FileText size={14} aria-label="Document" />, title: "Document" },
              { value: "text", label: <Code size={14} aria-label="Text" />, title: "Text" },
            ]} />
        )}
        <Button variant="ghost" size="sm" className="comp-local-folder-text__external shrink-0 gap-1" onClick={onOpenExternal}>
          <ExternalLink size={14} />
          Open External
        </Button>
      </div>
      {failed ? <p role="alert" className="comp-local-folder-text__failed p-4 opacity-70">{failed}</p> : (
        <div className="comp-local-folder-text__view relative min-h-0 flex-1">
          {(text === null || (showMarkdown ? !Markdown : !CodeEditor)) && <p className="comp-local-folder-text__loading p-4 opacity-70">Opening {name}…</p>}
          {text !== null && showMarkdown && Markdown && (
            // The editor takes its text when it mounts.
            <MarkdownText key={path} View={Markdown} text={text} resolveImageSrc={pictureAddress} onOpenLink={(url) => { void ctx.sdk.openExternal?.(url); }} />
          )}
          {text !== null && !showMarkdown && CodeEditor && (
            <CodeEditor className="absolute inset-0" value={text} language={LANGUAGES[extensionOf(name)] ?? extensionOf(name)}
              theme={dark ? "vs-dark" : "vs"} readOnly minimap={false} wordWrap="on" />
          )}
        </div>
      )}
    </div>
  );
}

function MarkdownText({ View, text, ...props }: { View: ComponentType<LiveMarkdownEditorProps> } & { text: string } & Pick<LiveMarkdownEditorProps, "resolveImageSrc" | "onOpenLink">) {
  const [editor, setEditor] = useState<{ setContent(markdown: string): void } | null>(null);
  useEffect(() => { editor?.setContent(withoutFrontmatter(text)); }, [editor, text]);
  // For reading there is no toolbar: the editor draws it where nobody sees it.
  const [toolbar] = useState(() => document.createElement("div"));
  const Live = View as ComponentType<LiveMarkdownEditorProps & { ref?: (value: { setContent(markdown: string): void } | null) => void }>;
  return <Live ref={setEditor} className="absolute inset-0" toolbarContainer={toolbar} readOnly {...props} />;
}
