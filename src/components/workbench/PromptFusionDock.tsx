import {
  AssistantComposerFrame,
  AssistantComposerToolbar,
} from "../assistant/AssistantComposer";
import { useUiText } from "@/i18n";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type RefObject,
  type HTMLAttributes,
} from "react";
import { ArrowUp, Check, FileText, Loader2, MessageSquare, Settings2, Sparkles, Square, X } from "lucide-react";
import type {
  AiAssistantContextImage,
  AiAssistantResizeHandlers,
} from "@/components/assistant/AiAssistant";
import { PromptModeSwitch } from "./PromptModeSwitch";
import { ImageZoomLightbox } from "./asset/ImageZoomLightbox";
import { extractClipboardImageFiles } from "@/lib/clipboard-images";
import { extractCanvasClipboardItems } from "@/components/canvas/canvas-clipboard";
import type { GeneratedImage } from "@/components/canvas/image-node-model";
import { isSendEnter } from "@/lib/send-on-enter";
import { ASSISTANT_WIDTHS, useAssistantWidth } from "@/lib/assistant-width";
import { useFusionCapsule } from "./use-fusion-capsule";
import { animateFusionShell, readFusionLayerOpacity, type FusionLayerOpacity } from "./fusion-shell-motion";
import "./prompt-fusion.css";
import "./prompt-fusion-capsule.css";
import "@/components/assistant/conversation-theme.css";

interface DockResizePointerHandlers {
  onPointerDown: (event: React.PointerEvent<HTMLButtonElement>) => void;
  onPointerMove: (event: React.PointerEvent<HTMLButtonElement>) => void;
  onPointerUp: (event: React.PointerEvent<HTMLButtonElement>) => void;
  onPointerCancel: (event: React.PointerEvent<HTMLButtonElement>) => void;
  onKeyDown: (event: React.KeyboardEvent<HTMLButtonElement>) => void;
}

interface Props {
  assistantEnabled?: boolean;
  assistantModeEnabled?: boolean;
  onAssistantModeChange?: (enabled: boolean) => void;
  panelRef?: RefObject<HTMLDivElement | null>;
  panelStyle?: CSSProperties;
  dockSide?: "left" | "right" | null;
  collapsed?: boolean;
  dragging?: boolean;
  autoCollapseToCapsule?: boolean;
  activeTaskCount?: number;
  activityLabel?: string;
  needsSetup?: boolean;
  resizePointerHandlers?: AiAssistantResizeHandlers;
  dockResizePointerHandlers?: DockResizePointerHandlers;
  headerPointerHandlers?: Pick<
    HTMLAttributes<HTMLElement>,
    "onPointerDown" | "onPointerMove" | "onPointerUp" | "onPointerCancel"
  >;
  rightRailOpen?: boolean;
  open: boolean;
  busy: boolean;
  inputDisabled: boolean;
  assistant: ReactNode;
  value: string;
  directValue: string;
  getDirectValue?: () => string;
  latestPrompt?: string;
  contextImages: AiAssistantContextImage[];
  controls: ReactNode;
  directEditor: ReactNode;
  directAction: ReactNode;
  extra?: ReactNode;
  confirmation?: ReactNode;
  confirmationId?: string;
  onOpenChange: (open: boolean) => void;
  onValueChange: (value: string) => void;
  onDirectValueChange: (value: string) => void;
  onPromptContextChange: (value: string | null) => void;
  onSubmit: () => void;
  onStop: () => void;
  onPasteImages: (files: File[]) => void;
  onPasteCanvasReferences: (images: GeneratedImage[]) => void;
}

export function PromptFusionDock(props: Props): React.ReactElement {
  const uiText = useUiText();

  const width = useAssistantWidth();
  const assistantEnabled = props.assistantEnabled ?? true;
  // Keep the standalone component's historical default for callers that do
  // not provide persisted mode state; the production dock passes this value
  // explicitly so the user's setting controls the initial mode.
  const assistantModeEnabled = assistantEnabled && (props.assistantModeEnabled ?? true);
  const mode = assistantModeEnabled ? "chat" : "generate";
  const [dirty, setDirty] = useState(false);
  const [contextPrompt, setContextPrompt] = useState<string | null>(null);
  const [preview, setPreview] = useState<AiAssistantContextImage | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const localDockRef = useRef<HTMLDivElement>(null);
  const dockRef = props.panelRef ?? localDockRef;
  const previousHeight = useRef<number | null>(null);
  const previousDragging = useRef(Boolean(props.dragging));
  const panelAnimation = useRef<Animation | null>(null);
  const paddingAnimation = useRef<Animation | null>(null);
  const conversationAnimation = useRef<Animation | null>(null);
  const placementAnimation = useRef<Animation | null>(null);
  const placementRect = useRef<DOMRect | null>(null);
  const placementRadius = useRef("");
  const placementPadding = useRef("");
  const placementOpacity = useRef<FusionLayerOpacity | undefined>(undefined);
  const placementContentWidth = useRef<number | undefined>(undefined);
  const placementSide = useRef(props.dockSide ?? null);
  const previousPadding = useRef<string | null>(null);
  const previousConversationHeight = useRef(0);
  const previousExpanded = useRef(false);
  const conversationRef = useRef<HTMLDivElement>(null);
  const [conversationLeaving, setConversationLeaving] = useState(false);
  const composerRef = useRef<HTMLDivElement>(null);
  const replacementRef = useRef<HTMLDivElement>(null);
  const composerHeight = useRef<number | null>(null);
  const composerAnimation = useRef<Animation | null>(null);
  const restoreComposerFocus = useRef(false);
  const hasConfirmation = assistantModeEnabled && Boolean(props.confirmation);
  const previousConfirmation = useRef(hasConfirmation);
  const conversationOpen =
    assistantModeEnabled && (props.open || Boolean(props.dockSide));
  const { compact: capsule, expand: expandCapsule, keepExpanded } = useFusionCapsule({
    enabled: Boolean(props.autoCollapseToCapsule && !props.dockSide && !props.collapsed),
    blocked: Boolean(props.dragging || hasConfirmation || props.inputDisabled || preview),
    panelRef: dockRef,
    onCollapse: () => {
      const dock = dockRef.current;
      placementRect.current = dock?.getBoundingClientRect() ?? null;
      if (dock) {
        placementRadius.current = getComputedStyle(dock).borderRadius;
        const composer = dock.querySelector<HTMLElement>(".prompt-fusion-composer");
        placementPadding.current = composer ? getComputedStyle(composer).padding : "";
      }
      props.onOpenChange(false);
    }
  });
  const placementCapsule = useRef(capsule);
  const activeTasks = props.activeTaskCount ?? 0;
  const capsuleBusy = props.busy || activeTasks > 0;
  const hadActivity = useRef(capsuleBusy);
  const [taskFinished, setTaskFinished] = useState(false);
  useEffect(() => {
    if (capsuleBusy) setTaskFinished(false);
    else if (hadActivity.current) setTaskFinished(true);
    hadActivity.current = capsuleBusy;
  }, [capsuleBusy]);
  useEffect(() => { setTaskFinished(false); }, [props.value, props.directValue]);
  useLayoutEffect(() => {
    if (props.open && capsule) expandCapsule();
  }, [props.open, capsule, expandCapsule]);
  const hasDraft = Boolean((assistantModeEnabled ? props.value : props.getDirectValue?.() ?? props.directValue).trim());
  const capsuleStatus = props.needsSetup ? uiText("需要配置模型")
    : props.busy ? props.activityLabel || uiText("正在处理")
    : activeTasks > 0 ? uiText("{{ui:0}} 项任务进行中", [activeTasks])
    : taskFinished ? uiText("任务已结束")
    : hasDraft ? uiText("草稿已保留") : uiText("开始创作");
  useLayoutEffect(() => {
    const dock = dockRef.current;
    if (!dock) return;
    const from = placementRect.current;
    const side = props.dockSide ?? null;
    const capsuleChanged = placementCapsule.current !== capsule;
    const changed = placementSide.current !== side || capsuleChanged;
    placementSide.current = side;
    placementCapsule.current = capsule;
    if (changed) {
      // 旧的会话高度动画不能参与新目标尺寸的测量。
      panelAnimation.current?.cancel();
      paddingAnimation.current?.cancel();
      panelAnimation.current = null;
      paddingAnimation.current = null;
    }
    const to = dock.getBoundingClientRect();
    const fromRadius = placementRadius.current;
    const toRadius = getComputedStyle(dock).borderRadius;
    placementRadius.current = toRadius;
    placementRect.current = to;
    if (!changed || !from || props.dragging || !dock.animate ||
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;

    const composer = dock.querySelector<HTMLElement>(".prompt-fusion-composer");
    const contentPadding = capsule ? placementPadding.current : composer ? getComputedStyle(composer).padding : "";
    const transition = animateFusionShell(dock, {
      from, to, side, capsule, capsuleChanged, fromRadius, toRadius,
      contentPadding, contentWidth: placementContentWidth.current, fromOpacity: placementOpacity.current,
      expanded: capsule ? previousExpanded.current : conversationOpen
    });
    const { animation } = transition;
    if (capsuleChanged && capsule && previousExpanded.current) setConversationLeaving(true);
    placementAnimation.current = animation;
    animation.onfinish = () => {
      if (placementAnimation.current !== animation) return;
      transition.cancel();
      placementAnimation.current = null;
      placementOpacity.current = undefined;
      placementContentWidth.current = undefined;
      placementRect.current = dock.getBoundingClientRect();
      previousHeight.current = placementRect.current.height;
      if (capsuleChanged) setConversationLeaving(false);
    };
    return () => {
      if (animation.playState === "running") {
        placementRect.current = dock.getBoundingClientRect();
        placementRadius.current = getComputedStyle(dock).borderRadius;
        placementOpacity.current = readFusionLayerOpacity(dock);
        placementContentWidth.current = Number.parseFloat(dock.style.getPropertyValue("--fusion-content-width")) || undefined;
      } else {
        placementContentWidth.current = undefined;
        placementOpacity.current = undefined;
      }
      transition.cancel();
      if (placementAnimation.current === animation) placementAnimation.current = null;
    };
  }, [props.dockSide, props.dragging, capsule, conversationOpen, dockRef]);
  useLayoutEffect(() => {
    const composer = composerRef.current;
    if (!composer) return;
    const from = composerHeight.current;
    composerAnimation.current?.cancel();
    const height = composer.getBoundingClientRect().height;
    composerHeight.current = height;
    const reduced = window.matchMedia?.(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    if (from !== null && from !== height && composer.animate && !reduced) {
      composerAnimation.current = composer.animate(
        [{ height: `${from}px` }, { height: `${height}px` }],
        {
          duration: hasConfirmation ? 280 : 220,
          easing: "cubic-bezier(.22,1,.36,1)",
        },
      );
    }
    const entered = previousConfirmation.current !== hasConfirmation;
    if (entered) {
      const layer = composer.querySelector<HTMLElement>(
        hasConfirmation
          ? ".prompt-fusion-replacement"
          : ".prompt-fusion-original",
      );
      if (!reduced)
        layer?.animate?.(
          [
            {
              opacity: 0,
              transform: `translateY(${hasConfirmation ? 8 : 4}px)`,
            },
            { opacity: 1, transform: "translateY(0)" },
          ],
          {
            duration: hasConfirmation ? 220 : 160,
            easing: "cubic-bezier(.22,1,.36,1)",
          },
        );
      if (
        hasConfirmation &&
        (dockRef.current?.contains(document.activeElement) ||
          document.activeElement === document.body)
      ) {
        restoreComposerFocus.current = true;
        replacementRef.current
          ?.querySelector<HTMLElement>("[tabindex='-1'], input:not(:disabled), textarea:not(:disabled), button:not(:disabled)")
          ?.focus({ preventScroll: true });
      } else if (!hasConfirmation && restoreComposerFocus.current) {
        inputRef.current?.focus({ preventScroll: true });
        restoreComposerFocus.current = false;
      }
    }
    previousConfirmation.current = hasConfirmation;
    return () => {
      // Layout-effect cleanup can see the newly committed children. Only sample
      // a running animation; otherwise retain the previous surface's height.
      if (composerAnimation.current?.playState === "running") {
        composerHeight.current = composer.getBoundingClientRect().height;
      }
      composerAnimation.current?.cancel();
    };
  }, [hasConfirmation, props.confirmationId, dockRef]);
  useEffect(() => {
    const composer = composerRef.current;
    if (!composer || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      if (composerAnimation.current?.playState !== "running") {
        composerHeight.current = composer.getBoundingClientRect().height;
      }
      const dock = dockRef.current;
      if (dock && panelAnimation.current?.playState !== "running") {
        previousHeight.current = dock.getBoundingClientRect().height;
      }
      if (dock && placementAnimation.current?.playState !== "running") {
        placementRect.current = dock.getBoundingClientRect();
      }
    });
    observer.observe(composer);
    if (dockRef.current) observer.observe(dockRef.current);
    return () => observer.disconnect();
  }, [dockRef]);
  const { open, dockSide, collapsed, dragging, onOpenChange } = props;
  useEffect(() => {
    if (!open || dockSide || collapsed || dragging || props.autoCollapseToCapsule) return;
    const onPointerDown = (event: PointerEvent): void => {
      const target = event.target;
      if (!(target instanceof Element) || dockRef.current?.contains(target))
        return;
      // Portaled menus and dialogs remain part of the dock interaction.
      if (
        target.closest(
          '[role="dialog"], [role="menu"], [role="listbox"], [data-radix-popper-content-wrapper]',
        )
      )
        return;
      previousHeight.current =
        dockRef.current?.getBoundingClientRect().height ??
        previousHeight.current;
      onOpenChange(false);
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    return () =>
      document.removeEventListener("pointerdown", onPointerDown, true);
  }, [open, dockSide, collapsed, dragging, onOpenChange, dockRef, props.autoCollapseToCapsule]);
  const submit = (): void => {
    if (
      !assistantEnabled ||
      props.busy ||
      props.inputDisabled ||
      !props.value.trim()
    )
      return;
    if (!conversationOpen) {
      previousHeight.current =
        dockRef.current?.getBoundingClientRect().height ??
        previousHeight.current;
      props.onOpenChange(true);
    }
    props.onSubmit();
  };
  useLayoutEffect(() => {
    const dock = dockRef.current;
    if (!dock) return;
    const composer = dock.querySelector<HTMLElement>(".prompt-fusion-composer");
    const conversation = conversationRef.current;
    const height = dock.getBoundingClientRect().height;
    const from = previousHeight.current;
    const padding = composer ? getComputedStyle(composer).padding : null;
    const fromPadding = previousPadding.current;
    const wasExpanded = previousExpanded.current;
    const wasDragging = previousDragging.current;
    previousHeight.current = height;
    previousPadding.current = padding;
    previousExpanded.current = conversationOpen;
    previousDragging.current = Boolean(props.dragging);
    if (conversationOpen && conversation) {
      previousConversationHeight.current = conversation.getBoundingClientRect().height;
    }
    // 胶囊过渡负责会话退场，不能在外壳开始收缩时先把会话隐藏。
    if (!(capsule && placementAnimation.current?.playState === "running")) setConversationLeaving(false);
    if (
      props.dragging || wasDragging || props.dockSide || placementAnimation.current?.playState === "running" || from === null ||
      !dock.animate || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    ) return;

    const duration = conversationOpen ? 360 : 240;
    const easing = "cubic-bezier(.16,1,.3,1)";
    const leaving = wasExpanded && !conversationOpen && assistantModeEnabled;
    if (leaving) setConversationLeaving(true);
    if (from !== height) {
      dock.setAttribute("data-fusion-transition", conversationOpen ? "expand" : "collapse");
      const animation = dock.animate(
        [{ height: `${from}px` }, { height: `${height}px` }],
        { duration, easing },
      );
      panelAnimation.current = animation;
      animation.onfinish = () => {
        if (panelAnimation.current !== animation) return;
        dock.removeAttribute("data-fusion-transition");
        previousHeight.current = dock.getBoundingClientRect().height;
        setConversationLeaving(false);
      };
    } else if (leaving) setConversationLeaving(false);
    if (composer && padding && fromPadding && padding !== fromPadding) {
      paddingAnimation.current = composer.animate(
        [{ padding: fromPadding }, { padding }], { duration, easing },
      );
    }
    if (conversation && conversationOpen !== wasExpanded) {
      conversationAnimation.current = conversation.animate(
        conversationOpen
          ? [{ opacity: 0, transform: "translateY(8px)" }, { opacity: 1, transform: "translateY(0)" }]
          : [{ opacity: 1 }, { opacity: 0 }],
        conversationOpen
          ? { duration: 220, delay: 45, easing, fill: "backwards" }
          : { duration: 100, easing, fill: "forwards" },
      );
    }
    return () => {
      // Sample visible values before cancelling so rapid reversals start in place.
      if (panelAnimation.current?.playState === "running") {
        previousHeight.current = dock.getBoundingClientRect().height;
      }
      if (composer && paddingAnimation.current?.playState === "running") {
        previousPadding.current = getComputedStyle(composer).padding;
      }
      panelAnimation.current?.cancel();
      paddingAnimation.current?.cancel();
      conversationAnimation.current?.cancel();
      panelAnimation.current = null;
      paddingAnimation.current = null;
      conversationAnimation.current = null;
      dock.removeAttribute("data-fusion-transition");
    };
  }, [conversationOpen, assistantModeEnabled, mode, props.dockSide, props.dragging, dockRef, capsule]);
  useEffect(() => {
    if (!inputRef.current) return;
    inputRef.current.style.height = "56px";
    inputRef.current.style.height = `${Math.min(128, inputRef.current.scrollHeight)}px`;
  }, [props.value, conversationOpen]);
  const nudge = (): void => setDirty(true);
  const resizePointerHandlers = props.resizePointerHandlers;
  return (
    <div
      ref={dockRef}
      className="prompt-fusion nodrag nopan nowheel"
      onPointerDownCapture={keepExpanded}
      onFocusCapture={keepExpanded}
      onClickCapture={() => {
        placementRect.current = dockRef.current?.getBoundingClientRect() ?? null;
        if (dockRef.current) placementRadius.current = getComputedStyle(dockRef.current).borderRadius;
      }}
      style={
        {
          "--assistant-width": `${ASSISTANT_WIDTHS[width]}px`,
          ...props.panelStyle,
          ...(capsule ? {
            position: "absolute", left: props.rightRailOpen ? "calc((100% - 352px) / 2)" : "50%",
            right: "auto", top: "auto", bottom: 20, transform: "translateX(-50%)",
            width: "max-content", maxWidth: `min(280px, calc(100% - ${props.rightRailOpen ? 392 : 32}px))`,
            height: "var(--fusion-capsule-height, 36px)", maxHeight: "none"
          } : {})
        } as CSSProperties
      }
      onPointerMove={props.headerPointerHandlers?.onPointerMove}
      onPointerUp={props.headerPointerHandlers?.onPointerUp}
      onPointerCancel={props.headerPointerHandlers?.onPointerCancel}
      data-assistant-dock-side={props.dockSide ?? "floating"}
      data-assistant-dock-collapsed={props.collapsed || undefined}
      data-assistant-dragging={props.dragging ? "" : undefined}
      inert={props.collapsed}
      aria-hidden={props.collapsed || undefined}
      data-assistant-width={width}
      data-edit-dock=""
      data-right-rail-open={props.rightRailOpen || undefined}
      data-fusion-mode={mode}
      data-assistant-enabled={assistantEnabled}
      data-fusion-expanded={conversationOpen}
      data-fusion-capsule={capsule || undefined}
      data-tour="prompt-card"
      aria-label={uiText("融合创作助手")}
    >
      {!props.dockSide && (assistantModeEnabled || conversationOpen) ? (
        <>
          <button
            type="button"
            inert={capsule}
            className="prompt-fusion-expand-handle"
            aria-label={uiText(
              conversationOpen ? "收起创作助手" : "展开创作助手",
            )}
            title={uiText(conversationOpen ? "收起创作助手" : "展开创作助手")}
            aria-expanded={conversationOpen}
            data-expanded={conversationOpen}
            onPointerDown={(event) => event.stopPropagation()}
            onClick={() => {
              previousHeight.current =
                dockRef.current?.getBoundingClientRect().height ??
                previousHeight.current;
              props.onOpenChange(!conversationOpen);
            }}
          >
            <svg
              className="prompt-fusion-expand-arrow"
              viewBox="0 0 32 14"
              fill="none"
              aria-hidden="true"
            >
              <path
                d="M5 9.25 12.8 5.55Q16 4.05 19.2 5.55L27 9.25"
                vectorEffect="non-scaling-stroke"
              />
            </svg>
          </button>
        </>
      ) : null}
      {assistantModeEnabled ? (
        <div
          ref={conversationRef}
          className="prompt-fusion-conversation"
          hidden={!conversationOpen && !conversationLeaving}
          data-leaving={conversationLeaving && !conversationOpen ? "" : undefined}
          style={conversationLeaving && !conversationOpen ? { height: previousConversationHeight.current } : undefined}
          inert={!conversationOpen}
          aria-hidden={!conversationOpen || undefined}
        >
          {props.assistant}
        </div>
      ) : null}
      {!conversationOpen && mode === "chat" ? (
        <div
          className="prompt-fusion-collapsed"
          data-assistant-drag-handle=""
          onPointerDown={props.headerPointerHandlers?.onPointerDown}
        >
          <MessageSquare size={17} aria-hidden="true" />
          <span className="prompt-fusion-collapsed-label">
            {uiText("创作助手")}
          </span>
          {props.busy ? (
            <span className="prompt-fusion-collapsed-status text-muted-foreground">
              {uiText("正在处理")}
            </span>
          ) : null}
        </div>
      ) : null}
      <div
        className="prompt-fusion-composer"
        data-confirming={hasConfirmation || undefined}
        inert={capsule}
        aria-hidden={capsule || undefined}
      >
        <div ref={composerRef} className="prompt-fusion-composer-swap">
          {hasConfirmation ? (
            <div
              ref={replacementRef}
              className="prompt-fusion-replacement"
              onFocusCapture={() => {
                restoreComposerFocus.current = true;
              }}
            >
              {props.confirmation}
            </div>
          ) : null}
          <div
            className="prompt-fusion-original"
            hidden={hasConfirmation}
            inert={hasConfirmation}
            aria-hidden={hasConfirmation || undefined}
          >
            <AssistantComposerFrame className="prompt-fusion-surface">
              <div className="prompt-fusion-extra">{props.extra}</div>
              <div className="prompt-fusion-context">
                {props.contextImages.map((image) => (
                  <div key={image.id} className="prompt-fusion-image">
                    <button
                      type="button"
                      onClick={() => setPreview(image)}
                      aria-label={uiText("查看 {{ui:0}}", [image.alt])}
                    >
                      <img src={image.src} alt={image.alt} />
                    </button>
                    {image.role !== "edit-target" ? (
                      <span>
                        <strong>{image.alt}</strong>
                        <small>{uiText("参考图")}</small>
                      </span>
                    ) : null}
                    {image.onRemove ? (
                      <button
                        type="button"
                        className="prompt-fusion-image-remove"
                        onClick={image.onRemove}
                        disabled={props.busy}
                        aria-label={uiText("移除 {{ui:0}}", [image.alt])}
                      >
                        <X />
                      </button>
                    ) : null}
                  </div>
                ))}
                {mode === "chat" && contextPrompt ? (
                  <span
                    className="prompt-fusion-context-chip"
                    title={contextPrompt}
                  >
                    {uiText("当前提示词")}
                    <button
                      type="button"
                      disabled={props.busy}
                      aria-label={uiText("移除提示词上下文")}
                      onClick={() => {
                        setContextPrompt(null);
                        props.onPromptContextChange(null);
                      }}
                    >
                      <X />
                    </button>
                  </span>
                ) : null}
              </div>
              {mode === "chat" ? (
                <textarea
                  ref={inputRef}
                  value={props.value}
                  rows={2}
                  aria-label={uiText("对话规划输入")}
                  placeholder={uiText("说说你的想法，或告诉我哪里需要调整…")}
                  disabled={props.inputDisabled}
                  onChange={(event) => props.onValueChange(event.target.value)}
                  onPaste={(event) => {
                    const canvasItems = extractCanvasClipboardItems(
                      event.clipboardData,
                    );
                    if (canvasItems?.length) {
                      event.preventDefault();
                      props.onPasteCanvasReferences(
                        canvasItems.map((item) => item.image),
                      );
                      return;
                    }
                    const files = extractClipboardImageFiles(
                      event.clipboardData,
                    );
                    if (files.length) {
                      event.preventDefault();
                      props.onPasteImages(files);
                    }
                  }}
                  onKeyDown={(event) => {
                    if (isSendEnter(event)) {
                      event.preventDefault();
                      submit();
                    }
                  }}
                />
              ) : (
                <div
                  className="prompt-fusion-direct-editor"
                  onInputCapture={nudge}
                >
                  {props.directEditor}
                </div>
              )}
              <AssistantComposerToolbar className="prompt-fusion-toolbar">
                {props.onAssistantModeChange ? (
                  <PromptModeSwitch enabled={assistantModeEnabled} onChange={props.onAssistantModeChange} />
                ) : null}
                <fieldset
                  disabled={props.busy}
                  className="prompt-fusion-controls"
                >
                  {props.controls}
                </fieldset>
                <div className="prompt-fusion-action">
                  {mode === "chat" ? (
                    <button
                      type="button"
                      className="prompt-fusion-send"
                      aria-label={props.busy ? uiText("停止") : uiText("发送")}
                      disabled={
                        !props.busy &&
                        (props.inputDisabled || !props.value.trim())
                      }
                      onClick={props.busy ? props.onStop : submit}
                    >
                      <span className="prompt-fusion-send-label">
                        {props.busy ? uiText("停止") : uiText("发送")}
                      </span>
                      {props.busy ? <Square /> : <ArrowUp />}
                    </button>
                  ) : (
                    props.directAction
                  )}
                </div>
              </AssistantComposerToolbar>
              {assistantEnabled &&
              mode === "generate" &&
              dirty &&
              props.latestPrompt &&
              props.latestPrompt !== props.directValue ? (
                <button
                  type="button"
                  className="prompt-fusion-update"
                  onClick={() => {
                    props.onDirectValueChange(props.latestPrompt!);
                    setDirty(false);
                  }}
                >
                  {uiText("使用 AI 最新提示词（替换当前草稿）")}
                </button>
              ) : null}
            </AssistantComposerFrame>
          </div>
        </div>
      </div>
      {props.autoCollapseToCapsule ? (
        <div className="prompt-fusion-capsule" inert={!capsule} aria-hidden={!capsule}>
          <button type="button" className="prompt-fusion-capsule-open" aria-label={uiText("展开创作输入区")} title={uiText("展开创作输入区")} aria-expanded={!capsule} onClick={expandCapsule}>
            <span className="prompt-fusion-capsule-icon" aria-hidden="true">
              {props.needsSetup ? <Settings2 />
                : capsuleBusy ? <Loader2 className="animate-spin motion-reduce:animate-none" />
                : taskFinished ? <Check /> : hasDraft ? <FileText /> : <Sparkles />}
            </span>
            <span className="prompt-fusion-capsule-status" role="status" aria-live="polite">{capsuleStatus}</span>
          </button>
          {props.busy ? <button type="button" className="prompt-fusion-capsule-stop" aria-label={uiText("停止")} onClick={props.onStop}><Square aria-hidden="true" /></button> : null}
        </div>
      ) : null}
      {props.open && !props.dockSide && !capsule && resizePointerHandlers
        ? (["nw", "ne", "sw", "se"] as const).map((corner) => (
            <button
              key={corner}
              type="button"
              data-assistant-resize-handle=""
              data-corner={corner}
              aria-label={uiText("调整助手大小")}
              title={uiText("调整助手大小")}
              onPointerDown={(event) =>
                resizePointerHandlers.onPointerDown(corner, event)
              }
              onPointerMove={resizePointerHandlers.onPointerMove}
              onPointerUp={resizePointerHandlers.onPointerUp}
              onPointerCancel={resizePointerHandlers.onPointerCancel}
              className={`prompt-fusion-resize-handle prompt-fusion-resize-${corner}`}
            />
          ))
        : null}
      {conversationOpen && props.dockSide && props.dockResizePointerHandlers ? (
        <button
          type="button"
          data-assistant-dock-resize-handle=""
          aria-label={uiText("调整助手侧栏宽度")}
          title={uiText("调整助手侧栏宽度")}
          onPointerDown={props.dockResizePointerHandlers.onPointerDown}
          onPointerMove={props.dockResizePointerHandlers.onPointerMove}
          onPointerUp={props.dockResizePointerHandlers.onPointerUp}
          onPointerCancel={props.dockResizePointerHandlers.onPointerCancel}
          onKeyDown={props.dockResizePointerHandlers.onKeyDown}
          className={`prompt-fusion-dock-resize-handle prompt-fusion-dock-resize-${props.dockSide}`}
        >
          <span aria-hidden="true" />
        </button>
      ) : null}
      {preview ? (
        <ImageZoomLightbox
          src={preview.src}
          alt={preview.alt}
          onClose={() => setPreview(null)}
        />
      ) : null}
    </div>
  );
}
