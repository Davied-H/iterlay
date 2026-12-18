// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CreationArtifactPanel } from "../src/components/workbench/CreationArtifactPanel";
import type { BoardCanvasNode } from "../shared/types";
import type { CreationArtifact } from "../shared/creation-session";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
let host: HTMLDivElement;
const node = { id: "canvas-1", type: "canvas", code: "<h1>Preview</h1>", framework: "html" } as BoardCanvasNode;
const artifact: CreationArtifact = { id: "a", kind: "canvas", boardId: "b", boardName: "Canvas", nodeId: node.id, status: "ready", prompt: "preview", createdAt: "2026-12-10T00:00:00Z" };
const onUpdate = vi.fn();
const onClose = vi.fn();
beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  vi.stubGlobal("imageWorkbench", { getBoard: vi.fn().mockResolvedValue({ id: "b", nodes: [node], images: {} }) });
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.unstubAllGlobals(); vi.clearAllMocks(); });
async function render(open = true) {
  await act(async () => root.render(createElement(CreationArtifactPanel, { artifacts: [artifact], open, onUpdate, onClose, onOpenBoard: vi.fn(), onRefine: vi.fn() })));
}
function button(label: string) { return [...host.querySelectorAll<HTMLButtonElement>("button")].find(item => item.getAttribute("aria-label") === label || item.textContent === label)!; }

describe("creation artifact preview", () => {
  it("keeps an opaque-origin Canvas frame across tab, device and panel visibility changes", async () => {
    await render();
    const frame = host.querySelector("iframe")!;
    expect(frame.getAttribute("sandbox")).toBe("allow-scripts");
    expect(frame.src).toContain("code-sandbox/index.html");
    await act(async () => button("代码").click());
    expect(host.querySelector("code")?.textContent).toBe(node.code);
    expect(host.querySelector("iframe")).toBe(frame);
    await act(async () => button("预览").click());
    await act(async () => { const select = host.querySelector("select")!; select.value = "390"; select.dispatchEvent(new Event("change", { bubbles: true })); });
    expect(host.querySelector("iframe")).toBe(frame);
    expect(frame.style.width).toBe("390px");
    await render(false);
    expect(host.querySelector(".creation-artifact-shell")?.hasAttribute("inert")).toBe(true);
    expect(host.querySelector("iframe")).toBe(frame);
    await render(true);
    expect(host.querySelector("iframe")).toBe(frame);
  });
  it("accepts runtime messages only from its own sandbox and retries with a fresh frame", async () => {
    await render();
    const frame = host.querySelector("iframe")!;
    const post = vi.spyOn(frame.contentWindow!, "postMessage");
    await act(async () => window.dispatchEvent(new MessageEvent("message", { source: window, data: { source: "iterlay-code-sandbox", type: "ready" } })));
    expect(post).not.toHaveBeenCalled();
    await act(async () => window.dispatchEvent(new MessageEvent("message", { source: frame.contentWindow, data: { source: "iterlay-code-sandbox", type: "ready" } })));
    expect(post).toHaveBeenCalledWith({ source: "iterlay-code-host", code: node.code, framework: "html" }, "*");
    await act(async () => window.dispatchEvent(new MessageEvent("message", { source: frame.contentWindow, data: { source: "iterlay-code-sandbox", type: "error", message: "Compile failed" } })));
    expect(host.querySelector('[role="alert"]')?.textContent).toContain("Compile failed");
    await act(async () => button("重新运行").click());
    expect(host.querySelector("iframe")).not.toBe(frame);
    expect(host.querySelector('[role="alert"]')).toBeNull();
    await act(async () => button("停止运行").click());
    expect(host.querySelector("iframe")).toBeNull();
    expect(host.textContent).toContain("预览已停止");
  });
  it("shows a recoverable board loading error", async () => {
    const api = (globalThis as unknown as { imageWorkbench: { getBoard: ReturnType<typeof vi.fn> } }).imageWorkbench;
    api.getBoard.mockRejectedValueOnce(new Error("offline"));
    await render();
    expect(host.querySelector('[role="alert"]')?.textContent).toContain("预览加载失败");
    await act(async () => button("重试").click());
    expect(host.querySelector("iframe")).not.toBeNull();
  });
});
