import { useEffect, useRef, useState } from "react";
import { Play } from "lucide-react";
import { useUiText } from "@/i18n";
import { getImageWorkbenchApi, hasImageWorkbenchApi } from "@/lib/image-workbench-api";
import type { LinkBrowserFrame, LinkBrowserInput } from "@shared/link-browser";

export function LinkCompatibilityPreview({ source, reload, interacting, onStart, onNavigate }: {
  source: string;
  reload: number;
  interacting: boolean;
  onStart: () => void;
  onNavigate: (url: string) => void;
}) {
  const t = useUiText();
  const host = useRef<HTMLDivElement>(null);
  const keyboard = useRef<HTMLTextAreaElement>(null);
  const id = useRef<string | null>(null);
  const sequence = useRef(-1);
  const active = useRef(interacting); active.current = interacting;
  const navigate = useRef(onNavigate); navigate.current = onNavigate;
  const queue = useRef(Promise.resolve());
  const composing = useRef(false);
  const committedComposition = useRef("");
  const moveFrame = useRef<number | null>(null);
  const pendingMove = useRef<LinkBrowserInput | null>(null);
  const [frame, setFrame] = useState<LinkBrowserFrame>();
  const [error, setError] = useState("");
  const api = hasImageWorkbenchApi() ? getImageWorkbenchApi() : undefined;
  useEffect(() => {
    let disposed = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let created: string | undefined;
    sequence.current = -1;
    setFrame(undefined); setError("");
    const size = () => {
      const width = host.current?.clientWidth || 800;
      const height = host.current?.clientHeight || 500;
      const visualWidth = host.current?.getBoundingClientRect().width || width;
      return { width, height, pixelRatio: Math.min(2, Math.max(1.5, window.devicePixelRatio * visualWidth / width)) };
    };
    const poll = async (): Promise<void> => {
      if (disposed || !created || !api) return;
      try {
        const next = await api.getLinkBrowserFrame(created, sequence.current, size(), active.current && !document.hidden);
        if (disposed) return;
        sequence.current = next.sequence;
        setFrame(current => ({ ...next, image: next.image ?? current?.image }));
        if (/^https?:\/\//iu.test(next.url)) navigate.current(next.url);
        if (next.error) setError(next.error);
        timer = setTimeout(() => void poll(), active.current && !document.hidden ? 120 : 600);
      } catch (reason) { if (!disposed) setError(reason instanceof Error ? reason.message : t("兼容预览连接已中断，请刷新重试。")); }
    };
    void (async () => {
      try {
        if (!api?.createLinkBrowser) throw new Error(t("请刷新页面并连接本机工作台服务，再使用兼容预览。"));
        const result = await api.createLinkBrowser(source, size());
        created = result.id;
        if (disposed) { await api.closeLinkBrowser(created); return; }
        id.current = created;
        await poll();
      } catch (reason) { if (!disposed) setError(reason instanceof Error ? reason.message : t("无法打开兼容预览。")); }
    })();
    return () => {
      disposed = true; clearTimeout(timer); id.current = null;
      if (moveFrame.current !== null) cancelAnimationFrame(moveFrame.current);
      if (created && api) void api.closeLinkBrowser(created).catch(() => undefined);
    };
  }, [source, reload, api, t]);
  useEffect(() => { if (!interacting) keyboard.current?.blur(); }, [interacting]);
  const send = (input: LinkBrowserInput): void => {
    const current = id.current;
    if (!current || !api || !active.current) return;
    queue.current = queue.current.then(async () => {
      if (id.current === current) await api.inputLinkBrowser(current, input);
    }).catch(reason => setError(reason instanceof Error ? reason.message : t("网页操作失败。")));
  };
  const point = (x: number, y: number) => {
    const rect = host.current!.getBoundingClientRect();
    return { x: (x - rect.left) / Math.max(1, rect.width) * (frame?.width ?? 800), y: (y - rect.top) / Math.max(1, rect.height) * (frame?.height ?? 500) };
  };
  const button = (value: number): "left" | "middle" | "right" => value === 1 ? "middle" : value === 2 ? "right" : "left";
  const text = (value: string): void => { if (value) send({ type: "text", text: value }); };
  return <div ref={host} className={`canvas-link-compatibility${interacting ? " nodrag nopan nowheel" : ""}`} data-interacting={interacting || undefined}
    onPointerDown={event => {
      if (!interacting) return;
      event.preventDefault(); event.stopPropagation();
      keyboard.current?.focus({ preventScroll: true });
      host.current?.setPointerCapture?.(event.pointerId);
      send({ type: "mouseDown", ...point(event.clientX, event.clientY), button: button(event.button), clickCount: event.detail === 2 ? 2 : 1 });
    }}
    onPointerUp={event => {
      if (!interacting) return;
      event.stopPropagation();
      send({ type: "mouseUp", ...point(event.clientX, event.clientY), button: button(event.button), clickCount: event.detail === 2 ? 2 : 1 });
      if (host.current?.hasPointerCapture?.(event.pointerId)) host.current.releasePointerCapture(event.pointerId);
    }}
    onPointerMove={event => {
      if (!interacting) return;
      pendingMove.current = { type: "mouseMove", ...point(event.clientX, event.clientY) };
      if (moveFrame.current === null) moveFrame.current = requestAnimationFrame(() => {
        moveFrame.current = null; if (pendingMove.current) send(pendingMove.current);
      });
    }}
    onContextMenu={event => { if (interacting) event.preventDefault(); }}
    onWheel={event => {
      if (!interacting) return;
      event.stopPropagation();
      const factor = event.deltaMode === 1 ? 32 : event.deltaMode === 2 ? frame?.height ?? 500 : 1;
      send({ type: "wheel", ...point(event.clientX, event.clientY), deltaX: -event.deltaX * factor, deltaY: -event.deltaY * factor });
    }}>
    {frame?.image ? <img src={frame.image} alt={t("网站兼容预览")} draggable={false} /> : null}
    {error ? <div className="canvas-link-web-error" role="alert"><strong>{t("兼容预览暂不可用")}</strong><p>{error}</p></div> : !frame?.image || frame.loading ? <div className="canvas-link-web-status" role="status">{t("正在载入网页…")}</div> : null}
    <textarea ref={keyboard} className="canvas-link-compatibility-keyboard" aria-label={t("网页键盘输入")} tabIndex={interacting ? 0 : -1} disabled={!interacting} autoComplete="off" spellCheck={false}
      onPointerDown={event => event.stopPropagation()}
      onCompositionStart={() => { composing.current = true; }}
      onCompositionEnd={event => { composing.current = false; committedComposition.current = event.data; text(event.data); event.currentTarget.value = ""; }}
      onInput={event => {
        if (composing.current || (event.nativeEvent as InputEvent).isComposing) return;
        const value = event.currentTarget.value || (event.nativeEvent as InputEvent).data || "";
        if (value !== committedComposition.current) text(value);
        committedComposition.current = ""; event.currentTarget.value = "";
      }}
      onPaste={event => { event.preventDefault(); text(event.clipboardData.getData("text/plain")); }}
      onKeyDown={event => {
        event.stopPropagation();
        if (event.nativeEvent.isComposing || composing.current) return;
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "v") return;
        const special: Record<string, string> = { Enter: "Return", Backspace: "Backspace", Delete: "Delete", Tab: "Tab", Escape: "Escape", ArrowLeft: "Left", ArrowRight: "Right", ArrowUp: "Up", ArrowDown: "Down", Home: "Home", End: "End", PageUp: "PageUp", PageDown: "PageDown" };
        const key = special[event.key] ?? ((event.metaKey || event.ctrlKey) && event.key.length === 1 ? event.key.toUpperCase() : undefined);
        if (!key) return;
        event.preventDefault();
        const modifiers: Array<"shift" | "control" | "alt" | "meta"> = [];
        if (event.shiftKey) modifiers.push("shift"); if (event.ctrlKey) modifiers.push("control");
        if (event.altKey) modifiers.push("alt"); if (event.metaKey) modifiers.push("meta");
        send({ type: "key", key, modifiers });
      }} />
    {!interacting && !error ? <div className="canvas-link-web-mask"><button type="button" className="canvas-link-web-start nodrag nopan nowheel" disabled={!frame?.image} aria-label={t("开始操作网页")} title={t("开始操作网页")} onPointerDown={event => event.stopPropagation()} onClick={event => { event.stopPropagation(); onStart(); }}><Play aria-hidden size={24} fill="currentColor" /></button></div> : null}
  </div>;
}
