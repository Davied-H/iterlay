// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { ReactFlowProvider, useStoreApi } from "@xyflow/react";
import { afterEach, expect, it, vi } from "vitest";
import { CanvasPlacement, type CanvasPlacementType } from "@/components/canvas/CanvasPlacement";

vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
vi.stubGlobal("DOMMatrixReadOnly", class { m22 = 1; });
vi.stubGlobal("ResizeObserver", class {
  observe() {}
  unobserve() {}
  disconnect() {}
});
let unmount: () => void;
afterEach(() => { act(unmount); vi.restoreAllMocks(); vi.useRealTimers(); });

it.each([
  ["generation", 340, 252], ["canvas", 680, 500], ["text", 320, 52],
  ["note", 320, 220], ["link", 800, 307], ["video-generation", 340, 513]
] as const)("%s 的预览跟随指针，点击时按当时的缩放和坐标居中", (type: CanvasPlacementType, width, height) => {
  vi.useFakeTimers();
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  unmount = () => { root.unmount(); host.remove(); };
  const place = vi.fn();
  const cancel = vi.fn();
  const rect = HTMLElement.prototype.getBoundingClientRect;
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function(this: HTMLElement) {
    if (this.matches(".react-flow__node > section")) return new DOMRect(0, 0, width, height);
    return rect.call(this);
  });
  let store: ReturnType<typeof useStoreApi>;
  function TestCanvas() {
    store = useStoreApi();
    return createElement(CanvasPlacement, { type, label: "预览", providers: [], advanced: false, audio: true,
      onPlace: place, onCancel: cancel });
  }
  act(() => root.render(createElement(ReactFlowProvider, { children: createElement(TestCanvas) })));
  const layer = host.querySelector<HTMLElement>(".canvas-placement-layer")!;
  const preview = layer.querySelector<HTMLElement>(".canvas-node-placement-preview")!;
  expect(preview.style.width).toBe(width + "px");
  expect(preview.style.height).toBe(height + "px");
  act(() => store.setState({ domNode: host, transform: [30, -25, 0.5] }));
  layer.dispatchEvent(new MouseEvent("pointermove", { bubbles: true, clientX: 200, clientY: 160 }));
  expect([preview.style.left, preview.style.top]).toEqual(["200px", "160px"]);
  expect(preview.style.transform).toContain("scale(0.5)");
  expect(place).not.toHaveBeenCalled();
  act(() => store.setState({ transform: [30, -25, 2] }));
  expect(preview.style.transform).toContain("scale(2)");
  layer.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: 430, clientY: 275 }));
  vi.runAllTimers();
  expect(place).toHaveBeenCalledWith({ x: 200 - width / 2, y: 150 - height / 2 });
  layer.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true }));
  expect(cancel).toHaveBeenCalledTimes(1);
  expect(place).toHaveBeenCalledTimes(1);
});
