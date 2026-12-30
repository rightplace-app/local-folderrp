import { describe, expect, it } from "vitest";
import { withoutFrontmatter } from "./TextViewer.js";

describe("a Markdown file shown as a document", () => {
  it("leaves its properties out, and nothing else", () => {
    expect(withoutFrontmatter("---\ntitle: Plan\ntags:\n  - a\n---\n\n# Plan\n")).toBe("# Plan\n");
    expect(withoutFrontmatter("---\r\nt: a\r\n---\r\nBody")).toBe("Body");
    expect(withoutFrontmatter("---\nA sentence here\n---\nB")).toBe("---\nA sentence here\n---\nB");
    expect(withoutFrontmatter("# Plan\n---\n")).toBe("# Plan\n---\n");
  });
});
