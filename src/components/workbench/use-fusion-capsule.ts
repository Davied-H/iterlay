import { useCallback, useEffect, useRef, useState, type RefObject } from "react";

export const FUSION_CAPSULE_BLUR_DELAY = 200;
export const FUSION_CAPSULE_DURATION = 340;
export const FUSION_CAPSULE_SAFE_MARGIN = 24;

const PORTAL_SELECTOR = '[role="dialog"], [role="menu"], [role="listbox"], [data-radix-popper-content-wrapper]';

/** 胶囊只收起展示层，输入和会话始终保留在原组件中。 */
export function useFusionCapsule({ enabled, blocked, panelRef, onCollapse }: {
  enabled: boolean;
  blocked: boolean;
  panelRef: RefObject<HTMLDivElement | null>;
  onCollapse: () => void;
}) {
  const [compact, setCompact] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const composing = useRef(false);
  const pageFocused = useRef(true);
  const collapseAction = useRef(onCollapse);
  collapseAction.current = onCollapse;

  const cancel = useCallback(() => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
  }, []);

  const expand = useCallback(() => {
    cancel();
    setCompact(false);
    window.requestAnimationFrame(() => {
      panelRef.current?.querySelector<HTMLElement>(
        '.prompt-fusion-original textarea:not(:disabled), .prompt-fusion-original [contenteditable="true"]'
      )?.focus({ preventScroll: true });
    });
  }, [cancel, panelRef]);

  useEffect(() => {
    if (!enabled || blocked) {
      cancel();
      setCompact(false);
      return;
    }
    if (compact) return;
    const panel = panelRef.current;
    if (!panel) return;
    let protectedPointer = false;
    const isVisibleOverlay = (element: Element): boolean => {
      if (element.closest('[hidden], [inert], [aria-hidden="true"], [data-state="closed"]')) return false;
      // 常驻菜单可能由祖先节点透明或隐藏，不能只检查菜单本身。
      for (let ancestor: Element | null = element; ancestor; ancestor = ancestor.parentElement) {
        const style = getComputedStyle(ancestor);
        if (style.display === "none" || style.visibility === "hidden" || style.visibility === "collapse" || parseFloat(style.opacity) === 0) return false;
      }
      return true;
    };
    const isPortal = (target: EventTarget | null): boolean => {
      const overlay = target instanceof Element ? target.closest(PORTAL_SELECTOR) : null;
      return Boolean(overlay && isVisibleOverlay(overlay));
    };
    const isInside = (target: EventTarget | null): boolean => target instanceof Node && panel.contains(target) || isPortal(target);
    const hasOpenOverlay = (): boolean => Array.from(document.querySelectorAll(PORTAL_SELECTOR)).some(isVisibleOverlay);
    const inSafeArea = (event: PointerEvent): boolean => {
      if (isInside(event.target)) return true;
      const rect = panel.getBoundingClientRect();
      // 未布局的节点没有可用的安全区（也避免把键盘生成的点击误判为边缘点击）。
      return rect.width > 0 && rect.height > 0 &&
        event.clientX >= rect.left - FUSION_CAPSULE_SAFE_MARGIN &&
        event.clientX <= rect.right + FUSION_CAPSULE_SAFE_MARGIN &&
        event.clientY >= rect.top - FUSION_CAPSULE_SAFE_MARGIN &&
        event.clientY <= rect.bottom + FUSION_CAPSULE_SAFE_MARGIN;
    };
    const schedule = (pointerOutside = false): void => {
      cancel();
      // 第一次外部点击只交给弹层关闭，避免连带收起底下的输入区。
      if (composing.current || !pageFocused.current || hasOpenOverlay()) return;
      timer.current = setTimeout(() => {
        timer.current = null;
        if (composing.current || !pageFocused.current || hasOpenOverlay() || isPortal(document.activeElement)) return;
        if (!pointerOutside && panel.contains(document.activeElement)) return;
        if (panel.contains(document.activeElement) && document.activeElement instanceof HTMLElement) {
          document.activeElement.blur();
        }
        collapseAction.current();
        setCompact(true);
      }, FUSION_CAPSULE_BLUR_DELAY);
    };
    const onPointerDown = (event: PointerEvent): void => {
      protectedPointer = inSafeArea(event) || hasOpenOverlay();
      if (protectedPointer) cancel();
      else schedule(true);
    };
    const onPointerEnd = (): void => { protectedPointer = false; };
    const onPointerMove = (event: PointerEvent): void => {
      if (timer.current !== null && inSafeArea(event)) cancel();
    };
    const onFocusIn = (event: FocusEvent): void => {
      if (protectedPointer || isInside(event.target)) cancel();
      // body/null 可能来自内部按钮失焦、切换输入模式或原生文件选择器，不代表用户离开。
      else if (event.target !== document.body && event.target !== document.documentElement) schedule();
    };
    const onCompositionStart = (): void => { composing.current = true; cancel(); };
    const onCompositionEnd = (): void => {
      composing.current = false;
    };
    const onWindowBlur = (): void => { pageFocused.current = false; cancel(); };
    const onWindowFocus = (): void => { pageFocused.current = true; };
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("pointermove", onPointerMove, true);
    document.addEventListener("pointerup", onPointerEnd, true);
    document.addEventListener("pointercancel", onPointerEnd, true);
    document.addEventListener("focusin", onFocusIn, true);
    panel.addEventListener("compositionstart", onCompositionStart);
    panel.addEventListener("compositionend", onCompositionEnd);
    window.addEventListener("blur", onWindowBlur);
    window.addEventListener("focus", onWindowFocus);
    return () => {
      cancel();
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("pointermove", onPointerMove, true);
      document.removeEventListener("pointerup", onPointerEnd, true);
      document.removeEventListener("pointercancel", onPointerEnd, true);
      document.removeEventListener("focusin", onFocusIn, true);
      panel.removeEventListener("compositionstart", onCompositionStart);
      panel.removeEventListener("compositionend", onCompositionEnd);
      window.removeEventListener("blur", onWindowBlur);
      window.removeEventListener("focus", onWindowFocus);
    };
  }, [enabled, blocked, compact, panelRef, cancel]);

  // React 的捕获事件可覆盖属于该组件、但挂到 body 的自定义 Portal。
  return { compact: enabled && !blocked && compact, expand, keepExpanded: cancel };
}
