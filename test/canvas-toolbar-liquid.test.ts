// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { CanvasNodeToolbarMotion as CanvasNodeToolbar } from "../src/components/canvas/CanvasNodeToolbarMotion";
import { toolbarLiquidShapes } from "../src/components/canvas/toolbar-liquid-shape";
vi.mock("@xyflow/react", () => ({ Position: { Top: "top", Bottom: "bottom" }, NodeToolbar: ({ isVisible, children }: { isVisible: boolean; children: React.ReactNode }) => isVisible ? children : null }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
async function fixture(reduced = false) {
  const container = document.createElement("div"); document.body.append(container);
  const root = createRoot(container);
  const media = Object.getOwnPropertyDescriptor(window, "matchMedia");
  Object.defineProperty(window, "matchMedia", { configurable: true, value: () => ({ matches: reduced }) });
  const width = vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(320);
  const height = vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(40);
  const previous = HTMLElement.prototype.animate;
  const records: Array<{ element: HTMLElement; options: KeyframeAnimationOptions; frames: Keyframe[]; onfinish: (() => void) | null; cancel: ReturnType<typeof vi.fn> }> = [];
  HTMLElement.prototype.animate = function (frames, options) {
    const record = { element: this, frames: frames as Keyframe[], options: options as KeyframeAnimationOptions, onfinish: null, cancel: vi.fn() };
    records.push(record); return record as unknown as Animation;
  };
  const render = async (visible: boolean) => { await act(async () => root.render(createElement(CanvasNodeToolbar, { isVisible: visible }, createElement("div", { role: "toolbar" }, createElement("button", null, "操作"))))); };
  await render(true);
  return { container, records, render, cleanup: async () => { await act(async () => root.unmount()); container.remove(); width.mockRestore(); height.mockRestore(); HTMLElement.prototype.animate = previous; if (media) Object.defineProperty(window, "matchMedia", media); else Reflect.deleteProperty(window, "matchMedia"); } };
}
describe("节点工具条水滴形变", () => {
  it("不同宽度与上下方向均使用可连续插值的闭合曲线", () => {
    for (const w of [72, 320, 720]) for (const flipped of [false, true]) {
      const shapes = toolbarLiquidShapes(w, 40, flipped);
      for (const shape of Object.values(shapes)) {
        expect(shape.match(/C /gu)).toHaveLength(12);
        expect(shape).toMatch(/^path\("M .* Z"\)$/u);
        expect(shape).not.toContain("NaN");
      }
      expect(shapes.dot).not.toBe(shapes.drop);
      expect(shapes.drop).not.toBe(shapes.full);
    }
  });
  it("退场保持定位和DOM，结束后才释放并立即禁止交互", async () => {
    const f = await fixture(); try {
      const button = f.container.querySelector("button");
      expect(f.records[0].options).toMatchObject({ duration: 460, pseudoElement: "::before" });
      await f.render(false);
      expect(f.container.querySelector("button")).toBe(button);
      expect(f.container.querySelector("[inert]")).not.toBeNull();
      const closing = f.records.filter(r => r.options.pseudoElement).at(-1)!;
      expect(closing.options.duration).toBe(300);
      await act(async () => closing.onfinish?.());
      expect(f.container.querySelector("button")).toBeNull();
    } finally { await f.cleanup(); }
  });
  it("反向切换取消旧时间线，过期完成事件不能隐藏新工具条", async () => {
    const f = await fixture(); try {
      await f.render(false);
      const closing = f.records.filter(r => r.options.pseudoElement).at(-1)!;
      await f.render(true);
      await act(async () => closing.onfinish?.());
      expect(closing.cancel).toHaveBeenCalled();
      expect(f.container.querySelector("button")).not.toBeNull();
      expect(f.container.querySelector("[data-morphing='enter']")).not.toBeNull();
    } finally { await f.cleanup(); }
  });
  it("减少动态效果直接显示和关闭，不保留动画表面", async () => {
    const f = await fixture(true); try {
      expect(f.records).toHaveLength(0);
      expect(f.container.querySelector("button")).not.toBeNull();
      await f.render(false);
      expect(f.container.querySelector("button")).toBeNull();
    } finally { await f.cleanup(); }
  });
});
