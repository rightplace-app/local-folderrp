import { describe, expect, it } from "vitest";
import { findProjectFolder, isProjectFolder } from "./project-folder.js";
import { urlPathBelow } from "../files-browser/file-address.js";

describe("the project's own folder", () => {
  it("is the folder itself, absolute or as a relative root, never one inside it", () => {
    expect(isProjectFolder("/work/site", "/work/site/")).toBe(true);
    expect(isProjectFolder("C:\\work\\site", "C:/work/site")).toBe(true);
    expect(isProjectFolder("/work/site", ".")).toBe(true);
    expect(isProjectFolder("/work/site", "/work/site/docs")).toBe(false);
    expect(isProjectFolder("/work/site", "rightplace/folder/x")).toBe(false);
    expect(isProjectFolder("/work/site", "/")).toBe(false);
    expect(isProjectFolder("/work/site", "")).toBe(false);
  });

  it("finds the Local Folder of that folder among the project's Resources", async () => {
    const config: Record<string, string> = { a: "/work/site/docs", b: "/work/site" };
    const ctx = {
      projectId: "p1",
      sdk: {
        projects: { list: async () => [{ id: "p1", name: "Site", folderPath: "/work/site" }] },
        resources: { list: async () => [{ id: "d", type: "docs" }, { id: "a", type: "folder" }, { id: "b", type: "folder" }] },
        resource: { getConfig: async (id: string) => ({ rootPath: config[id] }) },
      },
    };
    await expect(findProjectFolder(ctx as never)).resolves.toEqual({ name: "Site", folderPath: "/work/site", resourceId: "b" });
    config.b = "/elsewhere";
    await expect(findProjectFolder(ctx as never)).resolves.toMatchObject({ resourceId: null });
  });
});

describe("a PDF's address below the folder", () => {
  it("encodes each part and refuses a path outside", () => {
    expect(urlPathBelow("/work/site/", "/work/site/a b/c#1.pdf")).toBe("a%20b/c%231.pdf");
    expect(urlPathBelow("/work/site", "/work/site2/c.pdf")).toBeNull();
  });
});
