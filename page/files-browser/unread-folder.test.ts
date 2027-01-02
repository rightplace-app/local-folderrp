import { describe, expect, it } from "vitest";
import { afterReading, unreadFolderText, type UnreadFolders } from "./unread-folder.js";

describe("a folder that could not be read", () => {
  it("says RightPlace's reason", () => {
    expect(unreadFolderText(new Error("No access."))).toBe("Could not read this folder. No access.");
    expect(unreadFolderText({ message: "No access." })).toBe("Could not read this folder. No access.");
    expect(unreadFolderText(undefined)).toBe("Could not read this folder.");
  });

  it("is forgotten once it is read, and leaves the others alone", () => {
    const none: UnreadFolders = {};
    expect(afterReading(none, "/a")).toBe(none);
    const one = afterReading(none, "/a", { failed: "x" });
    expect(one).toEqual({ "/a": "Could not read this folder. x" });
    expect(afterReading(one, "/a", { failed: "x" })).toBe(one);
    expect(afterReading(afterReading(one, "/b", { failed: "y" }), "/a")).toEqual({ "/b": "Could not read this folder. y" });
  });
});
