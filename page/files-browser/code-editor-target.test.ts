import { describe, expect, it } from "vitest";
import {
  buildCodeAppletTabPath,
  findCodeEditorTarget,
  pickCodeEditorTarget,
  toCodeEditorRelativePath,
} from "./code-editor-target.js";

describe("toCodeEditorRelativePath", () => {
  it("accepts files inside the folder on POSIX and Windows paths", () => {
    expect(toCodeEditorRelativePath("/work/project", "/work/project/src/app.ts")).toBe("src/app.ts");
    expect(toCodeEditorRelativePath("/work/project/", "/work/project/app.ts")).toBe("app.ts");
    expect(toCodeEditorRelativePath("C:\\work\\project\\", "C:\\work\\project\\src\\app.ts")).toBe("src/app.ts");
  });

  it("refuses files outside the folder and unsafe relatives", () => {
    expect(toCodeEditorRelativePath("/work/project", "/work/project-other/app.ts")).toBeNull();
    expect(toCodeEditorRelativePath("/work/project", "/work/project/../secret.ts")).toBeNull();
    expect(toCodeEditorRelativePath("/work/project", "/work/project/")).toBeNull();
    expect(toCodeEditorRelativePath("", "/work/app.ts")).toBeNull();
  });
});

describe("pickCodeEditorTarget", () => {
  const resources = [
    { id: "dev-root", projectId: "default", rootPath: "/work" },
    { id: "app-root", projectId: "default", rootPath: "/work/app" },
    { id: "other-project", projectId: "other", rootPath: "/work/app/src" },
  ];

  it("picks the deepest matching Code resource and returns the relative file", () => {
    expect(pickCodeEditorTarget("/work/app/src/index.ts", "default", resources)).toEqual({
      resourceId: "other-project",
      relativeFile: "index.ts",
    });
    expect(pickCodeEditorTarget("/work/app/package.json", "default", resources)).toEqual({
      resourceId: "app-root",
      relativeFile: "package.json",
    });
  });

  it("prefers the current project when roots match and returns null without a match", () => {
    expect(pickCodeEditorTarget("/work/lib/a.ts", "default", [
      { id: "other", projectId: "other", rootPath: "/work" },
      { id: "mine", projectId: "default", rootPath: "/work" },
    ])).toEqual({ resourceId: "mine", relativeFile: "lib/a.ts" });
    expect(pickCodeEditorTarget("/elsewhere/a.ts", "default", resources)).toBeNull();
  });
});

describe("findCodeEditorTarget", () => {
  it("asks the host for the containing code_editor Resource and builds the new tab path", async () => {
    const findContainingFile = async (args: Record<string, unknown>) => {
      expect(args).toEqual({
        resourceType: "code_editor",
        path: "/work/app/src/a b.ts",
        projectId: "p1",
      });
      return { resourceId: "r1", relativePath: "src/a b.ts", projectId: "p1" };
    };
    const ctx = { projectId: "p1", sdk: { resources: { findContainingFile } } };
    const target = await findCodeEditorTarget(ctx as never, "/work/app/src/a b.ts");
    expect(target).toEqual({ resourceId: "r1", relativeFile: "src/a b.ts" });
    expect(buildCodeAppletTabPath("r1", "src/a b.ts", "tab-1"))
      .toBe("/tab/resource/r1?codeTab=tab-1&file=src%2Fa%20b.ts");
  });

  it("returns null when the host has no lookup, no match, or an unsafe relative path", async () => {
    const base = { projectId: "p1" };
    expect(await findCodeEditorTarget({ ...base, sdk: { resources: {} } } as never, "/work/a.ts")).toBeNull();
    expect(await findCodeEditorTarget({
      ...base,
      sdk: { resources: { findContainingFile: async () => null } },
    } as never, "/work/a.ts")).toBeNull();
    expect(await findCodeEditorTarget({
      ...base,
      sdk: { resources: { findContainingFile: async () => ({ resourceId: "r1", relativePath: "../a.ts" }) } },
    } as never, "/work/a.ts")).toBeNull();
  });
});
