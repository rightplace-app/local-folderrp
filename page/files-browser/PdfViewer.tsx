// A PDF of the folder, shown in place of the files. The page reads the file from the folder's file
// address and draws it itself: an Applet's page may not show a file in a frame of its own.

import { useEffect, useRef, useState } from "react";
import type { AppletCtx } from "@rightplace/applet-sdk/v2";
import { ArrowLeft, ExternalLink } from "lucide-react";
import { Button } from "@rightplace/ui";
import type { PDFDocumentProxy } from "pdfjs-dist";

import { urlPathBelow } from "./file-address.js";

/** Loaded with the first PDF: the folder list does not need it. */
async function pdfLibrary() {
  const [library, worker] = await Promise.all([import("pdfjs-dist"), import("pdfjs-dist/build/pdf.worker.min.mjs?url")]);
  library.GlobalWorkerOptions.workerSrc = worker.default;
  return library;
}

interface PageSize { width: number; height: number }

export default function PdfViewer({ ctx, folder, path, name, onOpenExternal, onClose }: {
  ctx: AppletCtx;
  folder: string;
  path: string;
  name: string;
  onOpenExternal: () => void;
  onClose: () => void;
}) {
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [sizes, setSizes] = useState<PageSize[]>([]);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    let end: (() => void) | undefined;
    setDoc(null);
    setSizes([]);
    setFailed(false);
    void (async () => {
      const below = urlPathBelow(folder, path);
      const base = below === null ? null : await ctx.sdk.fileUrls?.base();
      if (!base) throw new Error("This file has no address here");
      const [library, answer] = await Promise.all([pdfLibrary(), fetch(`${base.baseUrl.replace(/\/$/, "")}/${below}`)]);
      if (!answer.ok) throw new Error(`The file could not be read (${answer.status})`);
      const data = await answer.arrayBuffer();
      if (!live) return;
      const loading = library.getDocument({ data });
      end = () => { void loading.destroy(); };
      const opened = await loading.promise;
      // The first page's size stands for every page until a page is drawn.
      const first = (await opened.getPage(1)).getViewport({ scale: 1 });
      if (!live) return;
      setSizes(Array.from({ length: opened.numPages }, () => ({ width: first.width, height: first.height })));
      setDoc(opened);
    })().catch((error) => {
      if (!live) return;
      console.warn("[local-folder] the PDF could not be shown:", error);
      setFailed(true);
    });
    return () => { live = false; end?.(); };
  }, [ctx, folder, path]);

  return (
    <div className="comp-local-folder-pdf absolute inset-0 z-40 flex flex-col bg-background">
      <div className="comp-local-folder-pdf__toolbar flex shrink-0 items-center gap-2 border-b border-border px-3" style={{ height: "var(--toolbar-height)" }}>
        <Button variant="ghost" size="icon" className="comp-local-folder-pdf__back size-7 shrink-0" onClick={onClose} title="Back to files">
          <ArrowLeft size={15} />
        </Button>
        <span className="comp-local-folder-pdf__name min-w-0 flex-1 truncate opacity-70">{name}</span>
        {doc && <span className="comp-local-folder-pdf__count shrink-0 opacity-70">{doc.numPages === 1 ? "1 page" : `${doc.numPages} pages`}</span>}
        <Button variant="ghost" size="sm" className="comp-local-folder-pdf__external shrink-0 gap-1" onClick={onOpenExternal}>
          <ExternalLink size={14} />
          Open External
        </Button>
      </div>
      {failed && <p role="alert" className="comp-local-folder-pdf__failed p-4 opacity-70">This PDF cannot be shown here. Open it externally.</p>}
      {!failed && !doc && <p className="comp-local-folder-pdf__loading p-4 opacity-70">Opening {name}…</p>}
      {doc && (
        <div className="comp-local-folder-pdf__pages flex min-h-0 flex-1 flex-col items-center gap-3 overflow-auto p-3">
          {sizes.map((size, index) => <PdfPage key={index} doc={doc} number={index + 1} size={size} />)}
        </div>
      )}
    </div>
  );
}

/** One page, as wide as the view up to 1000 px; drawn when it comes near the visible part. */
function PdfPage({ doc, number, size }: { doc: PDFDocumentProxy; number: number; size: PageSize }) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [near, setNear] = useState(false);
  const [width, setWidth] = useState(0);
  const [own, setOwn] = useState(size);

  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const seen = new IntersectionObserver(([entry]) => setNear(!!entry?.isIntersecting), { rootMargin: "600px 0px" });
    const sized = new ResizeObserver(() => setWidth(Math.round(element.clientWidth)));
    seen.observe(element);
    sized.observe(element);
    return () => { seen.disconnect(); sized.disconnect(); };
  }, []);

  useEffect(() => {
    const target = canvas.current;
    if (!near || !width || !target) return;
    let live = true;
    let stop: (() => void) | undefined;
    void (async () => {
      const page = await doc.getPage(number);
      if (!live) return;
      const plain = page.getViewport({ scale: 1 });
      setOwn({ width: plain.width, height: plain.height });
      const viewport = page.getViewport({ scale: (width / plain.width) * (window.devicePixelRatio || 1) });
      target.width = Math.round(viewport.width);
      target.height = Math.round(viewport.height);
      const task = page.render({ canvas: target, viewport });
      stop = () => task.cancel();
      await task.promise;
    })().catch((error: unknown) => {
      if (live) console.warn(`[local-folder] page ${number} could not be drawn:`, error);
    });
    // A page far from view gives its picture's memory back.
    return () => { live = false; stop?.(); target.width = 0; target.height = 0; };
  }, [doc, number, near, width]);

  return (
    <div
      ref={box}
      className="comp-local-folder-pdf__page w-full max-w-[1000px] shrink-0 border border-border bg-white"
      style={{ aspectRatio: `${own.width} / ${own.height}` }}
    >
      <canvas ref={canvas} className="comp-local-folder-pdf__canvas block h-full w-full" aria-label={`Page ${number}`} role="img" />
    </div>
  );
}
