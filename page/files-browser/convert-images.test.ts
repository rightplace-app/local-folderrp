import { describe, expect, it } from "vitest";
import { convertedText, freeName, isConvertible, safeName, saveNew, urlPathBelow } from "./convert-images.js";

describe("the menu entry", () => {
  it("is for images", () => {
    expect(["a.PNG", "b.heic", "c.svg", "d.webp"].every(isConvertible)).toBe(true);
    expect(["a.pdf", "png", "b.txt", "c.ico"].some(isConvertible)).toBe(false);
  });
});

describe("the new file's name", () => {
  it("takes the first free number, whatever the case", () => {
    expect(freeName("photo.webp", ["photo.png"])).toBe("photo.webp");
    expect(freeName("photo.webp", ["Photo.WEBP", "photo 2.webp"])).toBe("photo 3.webp");
    expect(freeName("caf\u00e9.png", ["cafe\u0301.png"])).toBe("caf\u00e9 2.png");
  });
  it("cannot leave the folder", () => {
    expect(safeName("../../x/y.webp")).toBe("-..-x-y.webp");
    expect(safeName("a:b.png")).toBe("a-b.png");
    expect(safeName(" . ")).toBe("image");
  });
  it("is an address of the folder only for what lies in it", () => {
    expect(urlPathBelow("/w/site/", "/w/site/a b/c#1.png")).toBe("a%20b/c%231.png");
    expect(urlPathBelow("/w/site", "/w/site2/c.png")).toBeNull();
  });
});

describe("saving", () => {
  const folderWith = (names: string[], refuse?: (path: string) => unknown) => {
    const disk = new Set(names);
    const calls: Array<{ path: string; overwrite: boolean }> = [];
    return {
      disk, calls,
      files: {
        listEntries: async () => [...disk].map((name) => ({ name })),
        readFileBase64: async () => "",
        writeFileBase64: async ({ path, overwrite }: { path: string; overwrite: boolean }) => {
          calls.push({ path, overwrite });
          const error = refuse?.(path);
          if (error) throw error;
          disk.add(path.split("/").pop()!);
        },
      },
    };
  };
  it("only ever makes a new file", async () => {
    const { files, calls } = folderWith(["photo.webp"]);
    expect(await saveNew(files, "/w", "/w/in", "photo.webp", "AAAA")).toBe("photo 2.webp");
    expect(calls).toEqual([{ path: "/w/in/photo 2.webp", overwrite: false }]);
  });
  it("takes the next name when another program was quicker", async () => {
    const made = folderWith([], (path) => {
      if (path !== "/w/photo.webp") return null;
      made.disk.add("photo.webp");
      return new Error("taken");
    });
    expect(await saveNew(made.files, "/w", "/w", "photo.webp", "AAAA")).toBe("photo 2.webp");
  });
  it("tells every other failure once, and refuses what is too large before it writes", async () => {
    const full = new Error("no space");
    const { files, calls } = folderWith([], () => full);
    await expect(saveNew(files, "/w", "/w", "a.png", "AAAA")).rejects.toBe(full);
    expect(calls).toHaveLength(1);
    await expect(saveNew(files, "/w", "/w", "a.png", "A".repeat(16 * 1024 * 1024))).rejects.toThrow(/larger than 12 MB/);
    expect(calls).toHaveLength(1);
  });
});

describe("what the page says", () => {
  it("names what was saved and what was not", () => {
    expect(convertedText({ made: ["a.webp"], failed: [] })).toBe("Saved a.webp.");
    expect(convertedText({ made: ["a.webp", "b.webp"], failed: [{ name: "c.heic", reason: "It cannot be read." }] }))
      .toBe("Saved 2 converted images. c.heic was not converted: It cannot be read.");
  });
});
