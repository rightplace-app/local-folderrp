import { describe, expect, it } from "vitest";
import { kindOf, mayRun, openersFor, openersForFile, usualOpener } from "./open-with.js";

const docs = { appletId: "@rightplace/docs", label: "Docs" };
const other = { appletId: "@acme/notes", label: "Acme Notes" };
const names = (list: { opener: string }[]) => list.map((entry) => entry.opener);

describe("what opens a file", () => {
  it("knows the kind by the name", () => {
    expect(["a.MD", "page.html", "x.rs", "logo.PNG", "r.pdf", "movie.mp4", "Makefile"].map(kindOf))
      .toEqual(["markdown", "web", "code", "picture", "pdf", "other", "code"]);
  });

  it("lets the default app have only the files known to be shown there", () => {
    const runs = ["a.sh", "b.PY", "c.js", "d.jsx", "Install.command", "setup.exe", "x.AppImage", "a.bat.", "new.kind", "log.1", "tool", "pdf", "go", "txt", ".hidden", "Makefile", "README", ".env", "report.pdf ", "movie.mp4.", "a.txt. "];
    const shown = ["a.txt", "b.JSON", "c.md", "d.ts", "r.pdf", "movie.mp4", "notes.docx", "a.b.zip"];
    expect(runs.filter((name) => !mayRun(name))).toEqual([]);
    expect(shown.filter(mayRun)).toEqual([]);
  });

  it("puts the usual way first", () => {
    expect(names(openersFor("markdown", [other, docs]))).toEqual(["tool:@rightplace/docs", "tool:@acme/notes", "code", "default-app"]);
    expect(names(openersFor("code", []))).toEqual(["code", "default-app"]);
    expect(names(openersFor("pdf", []))).toEqual(["default-app"]);
    expect(names(openersFor("other", []))).toEqual(["default-app"]);
  });

  it("keeps the tools known here when RightPlace lists none yet, and names each once", () => {
    expect(names(openersFor("picture", []))).toEqual(["tool:@rightplace/image-editor", "default-app"]);
    expect(names(openersFor("markdown", [docs])).filter((opener) => opener.startsWith("tool:"))).toEqual(["tool:@rightplace/docs"]);
  });

  it("names Code once, also when RightPlace lists it as a tool", () => {
    expect(names(openersFor("code", [{ appletId: "@rightplace/code", label: "Code" }]))).toEqual(["code", "default-app"]);
  });

  it("works on a RightPlace that cannot list tools", () => {
    expect(names(openersFor("markdown", null))).toEqual(["tool:@rightplace/docs", "code", "default-app"]);
    expect(names(openersFor("markdown", null, { missing: ["@rightplace/docs"] }))).toEqual(["code", "default-app"]);
    expect(names(openersFor("picture", null))).toEqual(["tool:@rightplace/image-editor", "default-app"]);
  });

  it("offers the computer's own apps for the files they open", () => {
    const apps = [{ name: "Zed", group: "code" }, { name: "Photoshop", group: "image" }] as const;
    expect(names(openersFor("code", [], { apps }))).toEqual(["code", "app:Zed", "default-app"]);
    expect(names(openersFor("picture", null, { apps }))).toEqual(["tool:@rightplace/image-editor", "app:Photoshop", "default-app"]);
    expect(names(openersFor("pdf", [], { apps }))).toEqual(["default-app"]);
    // Without a tool the person's own app comes first.
    expect(names(openersFor("markdown", [], { apps, missing: ["@rightplace/docs", "@rightplace/code"] }))).toEqual(["app:Zed", "default-app"]);
    const code = openersFor("code", [], { apps });
    expect(names(openersForFile("/u/me/a.ts", code))).toContain("app:Zed");
    expect(names(openersForFile("/u/me/.env", code))).not.toContain("app:Zed");
    expect(names(openersForFile("/u/me/.github/ci.yml", code))).not.toContain("app:Zed");
  });

  it("keeps the person's choice, and says when it is gone", () => {
    const choices = { markdown: "tool:@acme/notes" } as const;
    expect(usualOpener("markdown", choices, openersFor("markdown", [docs, other]))).toEqual({ choice: { opener: "tool:@acme/notes", label: "Acme Notes" }, gone: false });
    const left = usualOpener("markdown", choices, openersFor("markdown", [docs]));
    expect([left.choice.opener, left.gone]).toEqual(["tool:@rightplace/docs", true]);
  });
});
