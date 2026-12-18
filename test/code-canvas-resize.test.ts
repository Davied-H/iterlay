// @vitest-environment jsdom
import { act, createElement, useState, type ComponentProps } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import type { NodeResizeControl } from "@xyflow/react";
import { CodeCanvasNode } from "@/components/code-canvas/CodeCanvasNode";

// 节点交互测试直接使用已加载的动画组件，分包加载由独立用例覆盖。
vi.mock("@/components/canvas/CanvasNodeToolbar", async () => {
  const { CanvasNodeToolbarMotion } = await import("@/components/canvas/CanvasNodeToolbarMotion");
  return { CanvasNodeToolbar: CanvasNodeToolbarMotion };
});
const control = vi.hoisted(() => ({ current: null as ComponentProps<typeof NodeResizeControl> | null }));
vi.mock("@xyflow/react", async original => ({
  ...await original<typeof import("@xyflow/react")>(),
  useStore: (selector: (state: { nodeLookup: Map<string, never> }) => unknown) => selector({ nodeLookup: new Map<string, never>() }),
  NodeToolbar: ({ children }: { children: React.ReactNode }) => children,
  NodeResizeControl: (props: ComponentProps<typeof NodeResizeControl>) => { control.current = props; return null; }
}));
vi.mock("@/components/code-canvas/CodeEditor", () => ({ default: () => null }));
vi.mock("@/components/code-canvas/PreviewViewport", () => ({
  PreviewViewport: ({ frame }: { frame: React.RefObject<HTMLIFrameElement | null> }) => createElement("iframe", { ref: frame })
}));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: ReturnType<typeof createRoot> | undefined;
let host: HTMLDivElement | undefined;
afterEach(async () => { await act(async () => root?.unmount()); host?.remove(); control.current = null; });

it("Canvas自由缩放保留运行预览、记录一次开始并恢复保存的尺寸", async () => {
  const before = vi.fn();
  const changed = vi.fn();
  let saved = { code: "<h1>Hi</h1>", framework: "html", displayWidth: 680, displayHeight: 500 };
  function Harness() {
    const [data, setData] = useState(saved);
    return createElement(CodeCanvasNode, {
      id: "canvas", selected: true, type: "codeCanvasNode", zIndex: 0,
      dragging: false, draggable: true, selectable: true, deletable: true,
      isConnectable: false, positionAbsoluteX: 0, positionAbsoluteY: 0,
      data: { ...data, onBeforeChange: before, onChange: (_id: string, patch: Partial<typeof saved>, recordHistory?: boolean) => {
        changed(patch, recordHistory); saved = { ...saved, ...patch }; setData(saved);
      } }
    } as ComponentProps<typeof CodeCanvasNode>);
  }
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
  await act(async () => root?.render(createElement(Harness)));
  await act(async () => host!.querySelectorAll<HTMLButtonElement>('[role="tab"]')[1].click());
  const preview = host.querySelector("iframe");
  expect(preview).not.toBeNull();
  expect(control.current?.keepAspectRatio).toBe(false);
  const event = {} as Parameters<NonNullable<ComponentProps<typeof NodeResizeControl>["onResize"]>>[0];
  const size = { x: 0, y: 0, width: 980, height: 360 };
  act(() => control.current?.onResizeStart?.(event, size));
  act(() => control.current?.onResize?.(event, { ...size, direction: [1, 1] }));
  expect(host.querySelector<HTMLElement>("[data-code-canvas-node]")?.style.width).toBe("980px");
  expect(host.querySelector<HTMLElement>("[data-code-canvas-node]")?.style.height).toBe("360px");
  expect(host.querySelector("iframe")).toBe(preview);
  expect(host.querySelector<HTMLElement>(".code-canvas__body")?.style.pointerEvents).toBe("none");
  act(() => control.current?.onResizeEnd?.(event, size));
  expect(before).toHaveBeenCalledOnce();
  expect(changed).toHaveBeenCalledWith({ displayWidth: 980, displayHeight: 360 }, false);
  expect(saved.code).toBe("<h1>Hi</h1>");
  expect(host.querySelector("iframe")).toBe(preview);
  await act(async () => root?.unmount());
  root = createRoot(host);
  await act(async () => root?.render(createElement(Harness)));
  expect(host.querySelector<HTMLElement>("[data-code-canvas-node]")?.style.width).toBe("980px");
  expect(host.querySelector<HTMLElement>("[data-code-canvas-node]")?.style.height).toBe("360px");
});
