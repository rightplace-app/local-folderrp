// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@rightplace/ui", () => ({ Button: (props: Record<string, unknown>) => <button type="button" {...props} /> }));

import { ChooseFolder, useToolFolder } from "./ChooseFolder.js";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const site = { path: "/work/site", name: "site" };
let end = () => {};
afterEach(() => act(() => end()));

async function open(toolFolder: object | undefined) {
  const drops: Array<(drop: { receiptId: string }) => void> = [];
  const ctx = { sdk: { toolFolder, drops: { on: (cb: never) => { drops.push(cb); return () => { drops.length = 0; }; } } } } as never;
  function Page() {
    const { folder, error, choose } = useToolFolder(ctx, "root");
    if (folder === undefined) return <i>wait</i>;
    return folder ? <b>{folder.path}</b> : <ChooseFolder ctx={ctx} title="Open a folder" note="" error={error} onChoose={choose} />;
  }
  const box = document.createElement("div");
  const root = createRoot(box);
  end = () => root.unmount();
  await act(async () => root.render(<Page />));
  return { box, drops, click: () => act(async () => box.querySelector("button")!.click()) };
}

describe("the start of a tool tab", () => {
  it("opens the folder the person chose, and stays when the dialog was closed", async () => {
    const choose = vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce(site);
    const { box, click } = await open({ current: async () => null, choose });
    await click();
    expect(box.querySelector("h2")?.textContent).toBe("Open a folder");
    await click();
    expect(box.textContent).toBe("/work/site");
    expect(choose).toHaveBeenCalledWith({ profileId: "root" });
  });

  it("opens a dropped folder the same way, and says what it does not take", async () => {
    const drop = vi.fn().mockRejectedValueOnce(new Error("drop_one_folder")).mockResolvedValueOnce(site);
    const { box, drops } = await open({ current: async () => null, drop });
    await act(async () => drops[0]({ receiptId: "files" }));
    expect(box.querySelector("[role=alert]")?.textContent).toContain("Drop one folder");
    await act(async () => drops[0]({ receiptId: "folder" }));
    expect(drop).toHaveBeenLastCalledWith({ profileId: "root", receiptId: "folder" });
    expect(box.textContent).toBe("/work/site");
    // With a folder open the page's own drops are its own again.
    expect(drops).toHaveLength(0);
  });

  it("shows the folder again after the page was loaded again", async () => {
    expect((await open({ current: async () => site })).box.textContent).toBe("/work/site");
  });

  it("says so on a RightPlace without it", async () => {
    const { box, click } = await open(undefined);
    await click();
    expect(box.querySelector("[role=alert]")?.textContent).toContain("Update RightPlace");
  });
});
