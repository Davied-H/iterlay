// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { CanvasNodeToolbar } from "../src/components/canvas/CanvasNodeToolbar";
vi.mock("@xyflow/react", () => ({ Position: { Top: "top", Bottom: "bottom" }, NodeToolbar: ({ isVisible, children }: { isVisible: boolean; children: React.ReactNode }) => isVisible ? children : null }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
it("首次显示按需加载动画，加载完成后呈现可操作工具条", async () => {
  const host = document.createElement("div"), root = createRoot(host);
  document.body.append(host);
  try {
    await act(async () => root.render(createElement(CanvasNodeToolbar, { isVisible: false }, "隐藏")));
    expect(host.textContent).toBe("");
    await act(async () => {
      root.render(createElement(CanvasNodeToolbar, { isVisible: true }, createElement("button", null, "操作")));
    });
    await act(async () => { await vi.dynamicImportSettled(); });
    expect(host.querySelector("button")?.textContent).toBe("操作");
    await act(async () => root.render(createElement(CanvasNodeToolbar, { isVisible: false }, createElement("button", null, "操作"))));
    expect(host.querySelector("button")).toBeNull();
  } finally { await act(async () => root.unmount()); host.remove(); }
});
