import { lazy, Suspense, useRef, type ComponentProps } from "react";
import type { NodeToolbar } from "@xyflow/react";

const MotionToolbar = lazy(() => import("./CanvasNodeToolbarMotion").then(module => ({ default: module.CanvasNodeToolbarMotion })));
/** 首次选中或悬停后加载；之后保留组件以完成退出和反向切换。 */
export function CanvasNodeToolbar(props: ComponentProps<typeof NodeToolbar>) {
  const activated = useRef(false);
  if (props.isVisible !== false) activated.current = true;
  if (!activated.current) return null;
  return <Suspense fallback={null}><MotionToolbar {...props} /></Suspense>;
}
