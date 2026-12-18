// @vitest-environment jsdom
import { act, createElement, createRef } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { PreviewViewport } from "@/components/code-canvas/PreviewViewport";
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: ReturnType<typeof createRoot> | undefined;
let host: HTMLDivElement | undefined;
afterEach(() => { act(() => root?.unmount()); host?.remove(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it("默认真实自适应，节点变窄与设备切换均保留同一个iframe", () => {
  let width = 360;
  const height = 900;
  let notify!: () => void;
  vi.stubGlobal("ResizeObserver", class {
    constructor(callback: ResizeObserverCallback) { notify = () => callback([], this as ResizeObserver); }
    observe() {} unobserve() {} disconnect() {}
  });
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(function (this: HTMLElement) {
    return this.classList.contains("code-canvas__preview-stage") ? width : 0;
  });
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockImplementation(function (this: HTMLElement) {
    return this.classList.contains("code-canvas__preview-stage") ? height : 0;
  });
  const frame = createRef<HTMLIFrameElement>();
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
  const render = (mode?: "responsive" | "device") => act(() => root?.render(createElement(PreviewViewport, { frame, runKey: 1, visible: true, width: 1280, height: 800, mode })));
  render();
  const iframe = frame.current!;
  expect(iframe.style.width).toBe("100%");
  expect(iframe.style.height).toBe("100%");
  expect(iframe.style.transform).toBe("none");
  expect(host.textContent).toContain("360 × 900");
  width = 420; act(() => notify());
  expect(host.textContent).toContain("420 × 900");
  expect(frame.current).toBe(iframe);
  render("device");
  expect(iframe.style.width).toBe("1280px");
  expect(iframe.style.height).toBe("800px");
  expect(iframe.style.transform).toMatch(/^scale\(/u);
  expect(frame.current).toBe(iframe);
  render("responsive");
  expect(iframe.style.transform).toBe("none");
  expect(iframe.style.width).toBe("100%");
  expect(frame.current).toBe(iframe);
  expect(iframe.getAttribute("sandbox")).toBe("allow-scripts");
});
