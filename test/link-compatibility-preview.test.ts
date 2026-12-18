// @vitest-environment jsdom
import { act, createElement, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { LinkCompatibilityPreview } from "@/components/canvas/LinkCompatibilityPreview";
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: ReturnType<typeof createRoot> | undefined;
let host: HTMLDivElement | undefined;
afterEach(async () => { await act(async () => root?.unmount()); host?.remove(); vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers(); });
it("先加载兼容画面，播放只开启交互，缩放坐标正确且卸载关闭会话", async () => {
  vi.useFakeTimers();
  const api = {
    createLinkBrowser: vi.fn(async () => ({ id: "browser" })),
    getLinkBrowserFrame: vi.fn(async () => ({ sequence: 1, width: 800, height: 500, image: "data:image/png;base64,aGVsbG8=", url: "https://homepage.example/login", loading: false })),
    inputLinkBrowser: vi.fn(async () => undefined), closeLinkBrowser: vi.fn(async () => undefined)
  };
  vi.stubGlobal("imageWorkbench", api);
  function Harness() {
    const [interacting, setInteracting] = useState(false);
    return createElement(LinkCompatibilityPreview, { source: "https://homepage.example/", reload: 0, interacting, onStart: () => setInteracting(true), onNavigate: vi.fn() });
  }
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
  await act(async () => root?.render(createElement(Harness)));
  expect(api.createLinkBrowser).toHaveBeenCalledOnce();
  expect(host.querySelector("img")?.src).toContain("data:image/png");
  expect(api.inputLinkBrowser).not.toHaveBeenCalled();
  await act(async () => host!.querySelector<HTMLButtonElement>('[aria-label="开始操作网页"]')!.click());
  expect(api.createLinkBrowser).toHaveBeenCalledOnce();
  const surface = host.querySelector<HTMLElement>(".canvas-link-compatibility")!;
  vi.spyOn(surface, "getBoundingClientRect").mockReturnValue(new DOMRect(100, 50, 400, 250));
  await act(async () => surface.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, cancelable: true, clientX: 200, clientY: 100, button: 0 })));
  expect(api.inputLinkBrowser).toHaveBeenCalledWith("browser", expect.objectContaining({ type: "mouseDown", x: 200, y: 100 }));
  const input = host.querySelector("textarea")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(input, "中文");
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  expect(api.inputLinkBrowser).toHaveBeenCalledWith("browser", { type: "text", text: "中文" });
  await act(async () => root?.unmount()); root = undefined;
  expect(api.closeLinkBrowser).toHaveBeenCalledWith("browser");
});
