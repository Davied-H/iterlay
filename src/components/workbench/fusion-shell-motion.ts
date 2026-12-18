import { FUSION_CAPSULE_DURATION } from "./use-fusion-capsule";

export const FUSION_SHELL_EASING = "cubic-bezier(.22,1,.36,1)";
const layers = ["composer", "conversation", "capsule", "collapsed", "expand-handle"] as const;
export type FusionLayerOpacity = Partial<Record<typeof layers[number], number>>;

export function readFusionLayerOpacity(dock: HTMLElement): FusionLayerOpacity {
  return Object.fromEntries(layers.map(name => {
    const element = dock.querySelector<HTMLElement>(`.prompt-fusion-${name}`);
    const opacity = element ? Number.parseFloat(getComputedStyle(element).opacity) : 0;
    return [name, Number.isFinite(opacity) ? opacity : 1];
  }));
}

/** 外壳负责几何变化，内容保持最终排版宽度，避免收放时逐帧重排。 */
export function animateFusionShell(dock: HTMLElement, options: {
  from: DOMRect;
  to: DOMRect;
  side: "left" | "right" | null;
  capsule: boolean;
  capsuleChanged: boolean;
  fromRadius: string;
  toRadius: string;
  contentPadding: string;
  contentWidth?: number;
  expanded?: boolean;
  fromOpacity?: FusionLayerOpacity;
}) {
  const { from, to, side, capsule, capsuleChanged } = options;
  // CSS的999px胶囊圆角实际只取短边的一半，直接插值999会让面板长时间保持椭圆。
  const usedRadius = (value: string, rect: DOMRect): string => /^\d+(?:\.\d+)?px$/u.test(value)
    ? `${Math.min(Number.parseFloat(value), rect.width / 2, rect.height / 2)}px` : value;
  const fromRadius = usedRadius(options.fromRadius, from);
  const toRadius = usedRadius(options.toRadius, to);
  const horizontalAnchor = side === "right" ? 1 : side === "left" ? 0 : .5;
  const verticalAnchor = side ? 0 : 1;
  const x = from.left - to.left + (from.width - to.width) * horizontalAnchor;
  const y = from.top - to.top + (from.height - to.height) * verticalAnchor;
  const moving = !capsuleChanged || Math.abs(x) > .5 || Math.abs(y) > .5;
  const frames: Keyframe[] = [
    { width: `${from.width}px`, height: `${from.height}px`,
      ...(capsuleChanged ? { borderRadius: fromRadius } : {}),
      ...(moving ? { translate: `${x}px ${y}px` } : {}) },
    { width: `${to.width}px`, height: `${to.height}px`,
      ...(capsuleChanged ? { borderRadius: toRadius } : {}),
      ...(moving ? { translate: "0px 0px" } : {}) }
  ];
  const duration = capsuleChanged ? (capsule ? FUSION_CAPSULE_DURATION : 300) : side ? 360 : 300;
  const contentAnimations: Animation[] = [];
  if (capsuleChanged) {
    dock.style.setProperty("--fusion-content-width", `${capsule ? options.contentWidth ?? from.width : to.width}px`);
    dock.style.setProperty("--fusion-content-padding", options.contentPadding);
    dock.setAttribute("data-fusion-sizing", capsule ? "collapse" : "expand");
    const surfaceInset = options.expanded ? "0px" : "var(--fusion-header-space, 24px)";
    contentAnimations.push(dock.animate([
      { inset: `${capsule ? surfaceInset : "0px"} 0px 0px`, borderRadius: fromRadius },
      { inset: `${capsule ? "0px" : surfaceInset} 0px 0px`, borderRadius: toRadius }
    ], { duration, easing: FUSION_SHELL_EASING, fill: "both", pseudoElement: "::after" }));
    for (const name of layers) {
      const element = dock.querySelector<HTMLElement>(`.prompt-fusion-${name}`);
      if (!element?.animate) continue;
      const targetOpacity = (name === "capsule") === capsule ? 1 : 0;
      const initialOpacity = options.fromOpacity?.[name] ?? 1 - targetOpacity;
      // 内容先退出再收拢，展开先让出可读空间；文字不随外壳缩放。
      const entering = targetOpacity === 1;
      const chrome = name === "collapsed" || name === "expand-handle";
      const start = entering ? (chrome ? .8 : .48) : .0;
      const end = entering ? 1 : .24;
      contentAnimations.push(element.animate([
        { opacity: initialOpacity, offset: 0 },
        { opacity: initialOpacity, offset: start },
        { opacity: targetOpacity, offset: end },
        { opacity: targetOpacity, offset: 1 }
      ], { duration, easing: "linear", fill: "both" }));
    }
  }
  const animation = dock.animate(frames, { duration, easing: FUSION_SHELL_EASING, fill: "both" });
  const cancel = (): void => {
    animation.cancel();
    contentAnimations.forEach(item => item.cancel());
    dock.removeAttribute("data-fusion-sizing");
    dock.style.removeProperty("--fusion-content-width");
    dock.style.removeProperty("--fusion-content-padding");
  };
  return { animation, cancel };
}
