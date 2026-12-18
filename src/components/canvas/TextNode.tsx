import { CanvasNodeToolbar as NodeToolbar } from "./CanvasNodeToolbar";
import { useUiText } from "@/i18n";
import { memo, useEffect, useLayoutEffect, useRef, useState } from "react";
import { AlignCenter, AlignLeft, AlignRight, Bold, FileText, Plus, StickyNote, Type } from "lucide-react";
import type { BoardTextNode, CanvasTextStyle } from "@shared/types";
import { canvasNoteTextColor, normalizeCanvasColor, normalizeCanvasTextStyle } from "@shared/canvas-appearance";
import { CanvasColorPicker } from "./CanvasColorPicker";
import "./canvas-appearance.css";
import { Handle, NodeResizeControl, Position, useReactFlow, type NodeProps } from "@xyflow/react";
import { cn } from "@/lib/utils";
import { useDebouncedNodeCommit } from "./use-debounced-node-commit";
import { useDelayedConnectionPoints } from "./use-delayed-connection-points";
import type { ConnectionTargetPresentation } from "./connection-target-presentation";
import { TEXT_NODE_HEIGHT, TEXT_NODE_WIDTH } from "./canvas-node-layout";

export { TEXT_NODE_HEIGHT, TEXT_NODE_MIN_WIDTH, TEXT_NODE_WIDTH } from "./canvas-node-layout";
export const TEXT_NODE_MAX_HEIGHT = 560;
export const TEXT_NODE_MAX_LENGTH = 2000;

type CanvasNodeSide = "top" | "right" | "bottom" | "left";

export interface TextNodeData extends ConnectionTargetPresentation {
  text: string;
  presentation?: "plain" | "card" | "note";
  backgroundColor?: string;
  textStyle?: CanvasTextStyle;
  displayWidth?: number;
  onStyleChange?: (nodeId: string, patch: Partial<BoardTextNode>, record?: boolean) => void;
  title?: string;
  displayHeight?: number;
  heightMode?: "auto" | "manual";
  onBeforeChange?: () => void;
  onChange?: (nodeId: string, text: string) => void;
  onHeightChange?: (nodeId: string, height: number, mode: "auto" | "manual") => void;
  onConnectionHandlePointerDown?: (
    nodeId: string,
    side: CanvasNodeSide,
    clientX: number,
    clientY: number,
    pointerId: number | null
  ) => void;
}

const SIDES = [Position.Top, Position.Right, Position.Bottom, Position.Left] as const;
const SIDE_LABELS: Record<CanvasNodeSide, string> = { top: "上", right: "右", bottom: "下", left: "左" };

function CardTextNodeComponent({ id, data, selected }: NodeProps): React.ReactElement {
  const uiText = useUiText();

  const connectionPoints = useDelayedConnectionPoints();
  const { getZoom } = useReactFlow();
  const {
  text,
  title = "文本",
  displayHeight = TEXT_NODE_HEIGHT,
  heightMode = "auto",
  onBeforeChange,
  onChange,
  onHeightChange,
  onConnectionHandlePointerDown,
  connectionTargetActive,
  connectionSnapTargetHandle
} = data as unknown as TextNodeData;
  const [draft, setDraft] = useState(text);
  const [nodeHeight, setNodeHeight] = useState(() => clampTextNodeHeight(displayHeight));
  const [manualHeight, setManualHeight] = useState(heightMode === "manual");
  const [textareaOwnsWheel, setTextareaOwnsWheel] = useState(false);
  const nodeRef = useRef<HTMLElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const nodeHeightRef = useRef(nodeHeight);
  const resizeRef = useRef<{ pointerId: number; startY: number; startHeight: number } | null>(null);
  const { schedule, finish, cancel } = useDebouncedNodeCommit(
    (nextText: string) => onChange?.(id, nextText),
    undefined,
    onBeforeChange
  );
  nodeHeightRef.current = nodeHeight;

  useEffect(() => {
    cancel();
    setDraft(text);
  }, [cancel, text]);

  useEffect(() => {
    if (resizeRef.current) return;
    setNodeHeight(clampTextNodeHeight(displayHeight));
    setManualHeight(heightMode === "manual");
  }, [displayHeight, heightMode]);

  useLayoutEffect(() => {
    if (manualHeight || resizeRef.current) return;
    const node = nodeRef.current;
    const textarea = textareaRef.current;
    if (!node || !textarea) return;

    const previousHeight = textarea.style.height;
    textarea.style.height = "0px";
    const contentHeight = textarea.scrollHeight;
    textarea.style.height = previousHeight;
    const fixedHeight = node.getBoundingClientRect().height - textarea.clientHeight;
    const nextHeight = clampTextNodeHeight(fixedHeight + Math.max(128, contentHeight));
    setNodeHeight((current) => current === nextHeight ? current : nextHeight);
    if (Math.abs(nextHeight - displayHeight) >= 1 || heightMode !== "auto") {
      onHeightChange?.(id, nextHeight, "auto");
    }
  }, [displayHeight, draft, heightMode, id, manualHeight, onHeightChange]);

  useLayoutEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea || document.activeElement !== textarea) return;
    setTextareaOwnsWheel(textarea.scrollHeight > textarea.clientHeight + 1);
  }, [draft, nodeHeight]);

  return (
    <section
      ref={nodeRef}
      data-text-node=""
      data-selected={selected ? "true" : undefined}
      data-connection-points-visible={connectionPoints.visible ? "true" : undefined}
      data-connection-target-active={connectionTargetActive ? "true" : undefined}
      data-connection-snap-target={connectionSnapTargetHandle}
      className={cn(
        "canvas-node-card canvas-workflow-node canvas-workflow-node--text group relative flex cursor-grab flex-col overflow-visible active:cursor-grabbing",
        selected && "canvas-workflow-node--selected"
      )}
      style={{ width: TEXT_NODE_WIDTH, height: nodeHeight }}
      aria-label={uiText("{{ui:0}}节点", [title])}
      onPointerEnter={connectionPoints.showConnectionPoints}
      onPointerLeave={connectionPoints.scheduleConnectionPointsHide}
    >
      <NodeHandles nodeId={id} onConnectionHandlePointerDown={onConnectionHandlePointerDown} />
      <header className="canvas-workflow-node__header">
        <span className="canvas-workflow-node__icon canvas-workflow-node__icon--text">
          <FileText aria-hidden />
        </span>
        <span className="canvas-workflow-node__title">{title}</span>
        {selected && (data as unknown as TextNodeData).onStyleChange ? <button type="button" className="nodrag canvas-appearance-button" onClick={() => (data as unknown as TextNodeData).onStyleChange?.(id, { presentation: "plain", displayHeight: 48, heightMode: "auto" })}>{uiText("纯文字")}</button> : null}
      </header>
      <div className="canvas-workflow-node__editor">
        <textarea
          ref={textareaRef}
          aria-label={uiText("文本内容")}
          value={draft}
          maxLength={TEXT_NODE_MAX_LENGTH}
          placeholder={uiText("写下画面意图、语气与关键约束...")}
          className={cn(
            "nodrag canvas-workflow-node__textarea",
            textareaOwnsWheel && "nopan nowheel"
          )}
          onChange={(event) => {
            const nextText = event.target.value;
            setDraft(nextText);
            schedule(nextText);
          }}
          onFocus={(event) => {
            setTextareaOwnsWheel(event.currentTarget.scrollHeight > event.currentTarget.clientHeight + 1);
          }}
          onBlur={() => {
            setTextareaOwnsWheel(false);
            finish();
          }}
          onPointerDown={(event) => event.stopPropagation()}
          onWheel={(event) => {
            if (textareaOwnsWheel) event.stopPropagation();
          }}
        />
        <footer className="canvas-workflow-node__meta">
          <span>{uiText("自动保存")}</span>
          <span className="canvas-workflow-node__count" aria-label={uiText("{{ui:0}} / {{ui:1}} 个字符", [draft.length, TEXT_NODE_MAX_LENGTH])}>
            {draft.length} / {TEXT_NODE_MAX_LENGTH}
          </span>
        </footer>
        <button
          type="button"
          role="separator"
          aria-label={uiText("调整文本输入框高度")}
          aria-orientation="horizontal"
          aria-valuemin={TEXT_NODE_HEIGHT}
          aria-valuemax={TEXT_NODE_MAX_HEIGHT}
          aria-valuenow={Math.round(nodeHeight)}
          title={uiText("拖拽调整高度 · 双击恢复自动适应")}
          data-resizing={resizeRef.current ? "true" : undefined}
          className="nodrag nopan canvas-text-resize-handle"
          onPointerDown={(event) => {
            if (event.button !== 0) return;
            event.preventDefault();
            event.stopPropagation();
            onBeforeChange?.();
            resizeRef.current = { pointerId: event.pointerId, startY: event.clientY, startHeight: nodeHeight };
            setManualHeight(true);
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerMove={(event) => {
            const resize = resizeRef.current;
            if (!resize || resize.pointerId !== event.pointerId) return;
            const nextHeight = clampTextNodeHeight(
              resize.startHeight + (event.clientY - resize.startY) / Math.max(getZoom(), 0.01)
            );
            nodeHeightRef.current = nextHeight;
            setNodeHeight(nextHeight);
          }}
          onPointerUp={(event) => {
            if (resizeRef.current?.pointerId !== event.pointerId) return;
            resizeRef.current = null;
            event.currentTarget.releasePointerCapture(event.pointerId);
            onHeightChange?.(id, nodeHeightRef.current, "manual");
          }}
          onPointerCancel={(event) => {
            if (resizeRef.current?.pointerId !== event.pointerId) return;
            resizeRef.current = null;
            setNodeHeight(clampTextNodeHeight(displayHeight));
            setManualHeight(heightMode === "manual");
          }}
          onDoubleClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            onBeforeChange?.();
            setManualHeight(false);
            onHeightChange?.(id, nodeHeight, "auto");
          }}
          onKeyDown={(event) => {
            const direction = event.key === "ArrowUp" ? -8 : event.key === "ArrowDown" ? 8 : 0;
            const targetHeight = event.key === "Home"
              ? TEXT_NODE_HEIGHT
              : event.key === "End"
                ? TEXT_NODE_MAX_HEIGHT
                : direction ? nodeHeight + direction : null;
            if (targetHeight === null) return;
            event.preventDefault();
            event.stopPropagation();
            onBeforeChange?.();
            const nextHeight = clampTextNodeHeight(targetHeight);
            nodeHeightRef.current = nextHeight;
            setManualHeight(true);
            setNodeHeight(nextHeight);
            onHeightChange?.(id, nextHeight, "manual");
          }}
        >
          <span aria-hidden />
        </button>
      </div>
    </section>
  );
}

export function clampTextNodeHeight(value: number): number {
  if (!Number.isFinite(value)) return TEXT_NODE_HEIGHT;
  return Math.round(Math.max(TEXT_NODE_HEIGHT, Math.min(TEXT_NODE_MAX_HEIGHT, value)));
}

interface NodeHandlesProps {
  nodeId: string;
  onConnectionHandlePointerDown?: TextNodeData["onConnectionHandlePointerDown"];
}

function NodeHandles({ nodeId, onConnectionHandlePointerDown }: NodeHandlesProps): React.ReactElement {
  const uiText = useUiText();

  return (
    <>
      {SIDES.map((position) => {
        const side = position.toLowerCase() as CanvasNodeSide;
        return (
          <div key={side} className={`image-node-connection-point image-node-connection-point--${side}`}>
            <Handle
              type="target"
              position={position}
              id={`target-${side}`}
              isConnectableStart
              className="image-node-connection-handle image-node-connection-handle--target nodrag nopan"
            />
            <Handle
              type="source"
              position={position}
              id={`source-${side}`}
              isConnectableEnd
              className="image-node-connection-handle image-node-connection-handle--source nodrag nopan"
            />
            <button
              type="button"
              aria-label={uiText("从{{ui:0}}侧创建连接", [uiText(SIDE_LABELS[side])])}
              className="nodrag nopan image-node-connection-trigger"
              onPointerDownCapture={(event) => {
                event.preventDefault();
                event.stopPropagation();
                onConnectionHandlePointerDown?.(
                  nodeId,
                  side,
                  event.clientX,
                  event.clientY,
                  event.pointerId
                );
              }}
              onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                if (event.detail !== 0) return;
                const rect = event.currentTarget.getBoundingClientRect();
                onConnectionHandlePointerDown?.(
                  nodeId,
                  side,
                  rect.left + rect.width / 2,
                  rect.top + rect.height / 2,
                  null
                );
              }}
            >
              <Plus aria-hidden className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </>
  );
}

function PlainTextNode({ id, data, selected }: NodeProps): React.ReactElement {
  const t = useUiText();
  const d = data as unknown as TextNodeData;
  const style = normalizeCanvasTextStyle(d.textStyle) ?? {};
  const isNote = d.presentation === "note";
  const fontSize = style.fontSize ?? (isNote ? 18 : 28);
  const noteBackground = normalizeCanvasColor(d.backgroundColor, true) ?? "#f3e8be";
  const noteInk = noteBackground === "transparent" ? "hsl(var(--foreground))" : canvasNoteTextColor(noteBackground);
  const [draft, setDraft] = useState(d.text);
  const [titleDraft, setTitleDraft] = useState(d.title ?? "便签");
  const [editing, setEditing] = useState(!d.text.trim());
  const [resizeWidth, setResizeWidth] = useState<number | null>(null);
  const [resizeHeight, setResizeHeight] = useState<number | null>(null);
  const editor = useRef<HTMLTextAreaElement>(null);
  const preview = useRef<HTMLDivElement>(null);
  const points = useDelayedConnectionPoints();
  const { schedule, finish, cancel } = useDebouncedNodeCommit((text: string) => d.onChange?.(id, text), undefined, d.onBeforeChange);
  const { schedule: scheduleTitle, finish: finishTitle, cancel: cancelTitle } = useDebouncedNodeCommit((title: string) => d.onStyleChange?.(id, { title }, false), undefined, d.onBeforeChange);
  useEffect(() => { cancel(); setDraft(d.text); }, [cancel, d.text]);
  useEffect(() => { cancelTitle(); setTitleDraft(d.title ?? "便签"); }, [d.title, cancelTitle]);
  useEffect(() => { if (editing && selected) editor.current?.focus(); }, [editing, selected]);
  useLayoutEffect(() => {
    const element = editing ? editor.current : preview.current;
    if (!element) return;
    if (editing) element.style.height = "0px";
    const bodyHeight = Math.max(Math.ceil(fontSize * (isNote ? 1.5 : 1.35) + (isNote ? 0 : 12)), element.scrollHeight);
    const height = isNote ? Math.max(220, bodyHeight + 80, d.heightMode === "manual" ? d.displayHeight ?? 220 : 0) : bodyHeight;
    if (editing) element.style.height = `${bodyHeight}px`;
    if (resizeWidth === null && Math.abs(height - (d.displayHeight ?? 48)) > 1) d.onHeightChange?.(id, height, isNote && d.heightMode === "manual" ? "manual" : "auto");
  }, [draft, editing, fontSize, d, id, style.fontWeight, resizeWidth, isNote]);
  const changeStyle = (patch: CanvasTextStyle): void => { finish(); finishTitle(); d.onStyleChange?.(id, { textStyle: { ...style, ...patch } }); };
  return <section data-text-node="" data-plain-text-node="" data-selected={selected ? "true" : undefined} data-connection-points-visible={points.visible ? "true" : undefined}
    className={cn("canvas-plain-text", isNote && "canvas-note-text")} tabIndex={editing ? -1 : 0} aria-label={t("文字节点")} style={{ width: resizeWidth ?? d.displayWidth ?? 320, minWidth: isNote ? 200 : 40, minHeight: isNote ? 220 : Math.ceil(fontSize * 1.35 + 12), backgroundColor: isNote ? noteBackground : undefined, height: isNote && (resizeHeight !== null || d.heightMode === "manual") ? Math.max(220, resizeHeight ?? d.displayHeight ?? 220) : undefined, fontSize, fontWeight: style.fontWeight ?? 400, color: style.color ?? (isNote ? noteInk : "hsl(var(--foreground))"), textAlign: style.textAlign ?? "left" }}
    onKeyDown={e => { if (e.target === e.currentTarget && (e.key === "Enter" || e.key === "F2")) { e.preventDefault(); e.stopPropagation(); setEditing(true); requestAnimationFrame(() => editor.current?.focus()); } }}
    onPointerEnter={points.showConnectionPoints} onPointerLeave={points.scheduleConnectionPointsHide} onDoubleClick={e => { e.stopPropagation(); setEditing(true); }}>
    <NodeHandles nodeId={id} onConnectionHandlePointerDown={d.onConnectionHandlePointerDown} />
    <NodeToolbar isVisible={selected} position={Position.Top} offset={10} className="nodrag nopan nowheel">
      <div role="toolbar" aria-label={t("文字样式")} className="canvas-text-toolbar" onPointerDown={e => e.stopPropagation()}>
        {isNote ? <CanvasColorPicker value={d.backgroundColor} label={t("便签底色")} onChange={backgroundColor => { finish(); finishTitle(); d.onStyleChange?.(id, { backgroundColor }); }} /> : null}
        <input key={fontSize} type="number" min={8} max={192} defaultValue={fontSize} className="canvas-text-size" aria-label={t("字号")} onBlur={e => { const value = Number(e.currentTarget.value); if (Number.isFinite(value) && value >= 8 && value <= 192 && value !== fontSize) changeStyle({ fontSize: value }); else e.currentTarget.value = String(fontSize); }} onKeyDown={e => { e.stopPropagation(); if (e.key === "Enter") e.currentTarget.blur(); }} />
        <button type="button" className="canvas-appearance-button" aria-label={t("加粗")} aria-pressed={style.fontWeight === 700} onClick={() => changeStyle({ fontWeight: style.fontWeight === 700 ? 400 : 700 })}><Bold size={15} /></button>
        <CanvasColorPicker value={style.color} transparent={false} label="文字颜色" onChange={color => changeStyle({ color })} />
        {([["left", AlignLeft], ["center", AlignCenter], ["right", AlignRight]] as const).map(([align, Icon]) => <button key={align} type="button" className="canvas-appearance-button" aria-label={t(align === "left" ? "左对齐" : align === "center" ? "居中对齐" : "右对齐")} aria-pressed={(style.textAlign ?? "left") === align} onClick={() => changeStyle({ textAlign: align })}><Icon size={15} /></button>)}
        <button type="button" className="canvas-appearance-button" aria-label={t(isNote ? "显示为纯文字" : "显示为便签")} onClick={() => { finish(); finishTitle(); d.onStyleChange?.(id, { presentation: isNote ? "plain" : "note", displayHeight: isNote ? 48 : 220, heightMode: "auto" }); }}>{isNote ? <Type size={15} /> : <StickyNote size={15} />}</button>
        <button type="button" className="canvas-appearance-button" aria-label={t("显示为文本卡片")} onClick={() => { finish(); d.onStyleChange?.(id, { presentation: "card", displayHeight: TEXT_NODE_HEIGHT, heightMode: "auto" }); }}><FileText size={15} /></button>
      </div>
    </NodeToolbar>
    {isNote ? <div className="canvas-note-header"><input className="canvas-note-title nodrag nopan" aria-label={t("便签标题")} maxLength={200} value={titleDraft} placeholder={t("便签标题")} onPointerDown={e => e.stopPropagation()} onChange={e => { setTitleDraft(e.target.value); scheduleTitle(e.target.value); }} onBlur={finishTitle} onKeyDown={e => e.stopPropagation()} /></div> : null}
    {editing ? <textarea ref={editor} className="canvas-plain-text__editor nodrag nopan nowheel" aria-label={t("文字内容")} maxLength={TEXT_NODE_MAX_LENGTH} placeholder={t(isNote ? "写下备注或想法…" : "输入文字")} value={draft}
      onChange={e => { setDraft(e.target.value); schedule(e.target.value); }}
      onBlur={e => { finish(); if (!(e.relatedTarget instanceof Element) || !e.relatedTarget.closest(".canvas-note-text")) setEditing(false); }}
      onPointerDown={e => e.stopPropagation()}
      onKeyDown={e => { e.stopPropagation(); if (e.key === "Escape" && !e.nativeEvent.isComposing) { finish(); setEditing(false); } }} />
      : <div ref={preview} className={cn("canvas-plain-text__content", !draft && "canvas-plain-text__placeholder")}>{draft || t("双击输入文字")}</div>}
    {selected && d.onStyleChange ? <NodeResizeControl position="bottom-right" resizeDirection={isNote ? undefined : "horizontal"} minWidth={isNote ? 200 : 40} minHeight={isNote ? 220 : 24} maxWidth={2400} onResizeStart={() => { finish(); d.onBeforeChange?.(); }} onResize={(_e, size) => { setResizeWidth(size.width); if (isNote) setResizeHeight(size.height); }} onResizeEnd={(_e, size) => { setResizeWidth(null); setResizeHeight(null); d.onStyleChange?.(id, { displayWidth: Math.round(size.width), displayHeight: isNote ? Math.max(220, size.height, ((editing ? editor.current : preview.current)?.scrollHeight ?? 0) + 80) : Math.max(Math.ceil(fontSize * 1.35 + 12), (editing ? editor.current : preview.current)?.scrollHeight ?? 0), heightMode: isNote ? "manual" : "auto" }, false); }} /> : null}
  </section>;
}

export const TextNode = memo(function TextNodeComponent(props: NodeProps): React.ReactElement {
  return ["plain", "note"].includes((props.data as unknown as TextNodeData).presentation ?? "") ? <PlainTextNode {...props} /> : <CardTextNodeComponent {...props} />;
});
