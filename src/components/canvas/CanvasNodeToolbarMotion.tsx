import { useLayoutEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { NodeToolbar, Position } from "@xyflow/react";
import { toolbarLiquidShapes } from "./toolbar-liquid-shape";
import "./canvas-node-toolbar.css";

type Props = ComponentProps<typeof NodeToolbar>;
/** 定位仍由React Flow负责，表面形变不改节点或工具条的布局。 */
export function CanvasNodeToolbarMotion({ isVisible = true, children, position = Position.Top, ...props }: Props) {
  const [retained, setRetained] = useState(Boolean(isVisible));
  const lastNodeId = useRef(props.nodeId);
  if (isVisible) lastNodeId.current = props.nodeId;
  return <NodeToolbar {...props} nodeId={isVisible ? props.nodeId : lastNodeId.current} position={position} isVisible={Boolean(isVisible) || retained}>
    <LiquidSurface visible={Boolean(isVisible)} flipped={position === Position.Bottom} onHidden={() => setRetained(false)} onShown={() => setRetained(true)}>{children}</LiquidSurface>
  </NodeToolbar>;
}

function LiquidSurface({ visible, flipped, children, onHidden, onShown }: {
  visible: boolean; flipped: boolean; children: ReactNode; onHidden: () => void; onShown: () => void;
}) {
  const shell = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const interrupted = useRef<{ shape: string; opacity: string } | null>(null);
  const hidden = useRef(onHidden); hidden.current = onHidden;
  const shown = useRef(onShown); shown.current = onShown;
  useLayoutEffect(() => {
    const element = shell.current, inner = content.current;
    if (!element || !inner) return;
    if (visible) shown.current();
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const width = element.offsetWidth, height = element.offsetHeight;
    if (reduced || !element.animate || !width || !height) {
      interrupted.current = null;
      if (!visible) hidden.current();
      return;
    }
    const shapes = toolbarLiquidShapes(width, height, flipped);
    const previous = interrupted.current;
    interrupted.current = null;
    element.dataset.morphing = visible ? "enter" : "exit";
    const duration = visible ? 460 : 300;
    const frames: Keyframe[] = previous ? [
      { clipPath: previous.shape, opacity: 1 },
      { clipPath: visible ? shapes.full : shapes.dot, opacity: visible ? 1 : 0 }
    ] : visible ? [
      { clipPath: shapes.dot, opacity: 1, offset: 0 },
      { clipPath: shapes.drop, opacity: 1, offset: .24 },
      { clipPath: shapes.settle, opacity: 1, offset: .78 },
      { clipPath: shapes.full, opacity: 1, offset: 1 }
    ] : [
      { clipPath: shapes.full, opacity: 1, offset: 0 },
      { clipPath: shapes.drop, opacity: 1, offset: .72 },
      { clipPath: shapes.dot, opacity: 0, offset: 1 }
    ];
    for (const frame of frames) frame.easing = visible ? "cubic-bezier(.22,.8,.24,1)" : "cubic-bezier(.4,0,.6,1)";
    const options: KeyframeAnimationOptions = { duration, fill: "both", easing: "linear" };
    const surfaceAnimation = element.animate(frames, { ...options, pseudoElement: "::before" });
    const maskAnimation = inner.animate(frames.map(frame => ({ clipPath: frame.clipPath, offset: frame.offset, easing: frame.easing })), options);
    const fadeAnimation = inner.animate(visible ? [
      { opacity: previous?.opacity ?? 0, offset: 0 },
      { opacity: previous?.opacity ?? 0, offset: .38 },
      { opacity: 1, offset: 1 }
    ] : [{ opacity: previous?.opacity ?? 1 }, { opacity: 0, offset: .32 }, { opacity: 0 }], { duration, fill: "both", easing: "linear" });
    let active = true;
    surfaceAnimation.onfinish = () => {
      if (!active) return;
      active = false;
      delete element.dataset.morphing;
      surfaceAnimation.cancel(); maskAnimation.cancel(); fadeAnimation.cancel();
      if (!visible) hidden.current();
    };
    return () => {
      if (active) interrupted.current = { shape: getComputedStyle(inner).clipPath, opacity: getComputedStyle(inner).opacity };
      active = false;
      surfaceAnimation.cancel(); maskAnimation.cancel(); fadeAnimation.cancel();
      delete element.dataset.morphing;
    };
  }, [visible, flipped]);
  return <div ref={shell} className="canvas-toolbar-liquid" inert={!visible} aria-hidden={!visible || undefined} data-anchor={flipped ? "top" : "bottom"}>
    <div ref={content} className="canvas-toolbar-liquid-content">{children}</div>
  </div>;
}
