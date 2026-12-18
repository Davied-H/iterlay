// @vitest-environment jsdom
import { act, createElement, useState, type ComponentProps } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import type { NodeResizeControl } from "@xyflow/react";
import { LinkNode } from "@/components/canvas/LinkNode";

const control = vi.hoisted(() => ({ current: null as ComponentProps<typeof NodeResizeControl> | null }));
vi.mock("@xyflow/react", async (original) => ({
  ...await original<typeof import("@xyflow/react")>(),
  NodeToolbar: () => null,
  NodeResizeControl: (props: ComponentProps<typeof NodeResizeControl>) => { control.current = props; return null; }
}));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const host = document.createElement("div");
let root: ReturnType<typeof createRoot> | undefined;
afterEach(() => { act(() => root?.unmount()); host.replaceChildren(); control.current = null; });

it.each(["card", "preview"] as const)("%s自由缩放后保留宽高，重新挂载保持尺寸", (viewMode) => {
  const changed = vi.fn();
  let saved = { url: "https://example.com/", viewMode, displayWidth: 800, displayHeight: 560 };
  function Harness() {
    const [data, setData] = useState(saved);
    return createElement(LinkNode, {
      id: "link", selected: true, type: "linkNode", zIndex: 0,
      dragging: false, draggable: true, selectable: true, deletable: true,
      isConnectable: false, positionAbsoluteX: 0, positionAbsoluteY: 0,
      data: { ...data, onChange: (_id: string, patch: Partial<typeof saved>) => {
        changed(patch); saved = { ...saved, ...patch }; setData(saved);
      } }
    } as ComponentProps<typeof LinkNode>);
  }
  root = createRoot(host);
  act(() => root?.render(createElement(Harness)));
  expect(control.current?.keepAspectRatio).toBe(false);
  expect(control.current?.resizeDirection).toBeUndefined();
  expect(control.current?.className).toContain("image-node-resize-handle");
  const event = {} as Parameters<NonNullable<ComponentProps<typeof NodeResizeControl>["onResize"]>>[0];
  const size = { x: 0, y: 0, width: 640, height: 390 };
  act(() => control.current?.onResizeStart?.(event, size));
  act(() => control.current?.onResize?.(event, { ...size, direction: [1, 1] }));
  expect(host.querySelector<HTMLElement>("[data-link-node]")?.style.height).toBe("390px");
  act(() => control.current?.onResizeEnd?.(event, size));
  expect(changed).toHaveBeenCalledWith(expect.objectContaining({ displayWidth: 640, displayHeight: 390 }));
  act(() => root?.unmount());
  root = createRoot(host);
  act(() => root?.render(createElement(Harness)));
  const card = host.querySelector<HTMLElement>("[data-link-node]");
  expect(card?.style.width).toBe("640px");
  expect(card?.style.height).toBe("390px");
});
