import { CanvasNodeToolbar as NodeToolbar } from "./CanvasNodeToolbar";
import { lazy, Suspense, memo, useEffect, useRef, useState } from "react";
import {
  NodeResizeControl,
  Position,
  type NodeProps,
} from "@xyflow/react";
import {
  Check,
  Globe2,
  ArrowRight,
  Copy,
  ExternalLink,
  Link2,
  Pencil,
  PanelTop,
  Pause,
  Play,
  RectangleHorizontal,
  RotateCw,
} from "lucide-react";
import { useUiText } from "@/i18n";
import { normalizeCanvasLinkUrl, normalizeCanvasAddressInput } from "@shared/canvas-link";
import type { BoardLinkNode } from "@shared/types";
import { useDebouncedNodeCommit } from "./use-debounced-node-commit";
const LinkCompatibilityPreview = lazy(() => import("./LinkCompatibilityPreview").then(module => ({ default: module.LinkCompatibilityPreview })));
import { useSitePreviewCheck } from "./use-site-preview-check";
import { useSiteIcon } from "./use-site-icon";
import "./canvas-appearance.css";

export interface LinkNodeData extends Record<string, unknown> {
  title?: string;
  url: string;
  description?: string;
  viewMode?: "card" | "preview";
  previewEngine?: "iframe" | "browser";
  cardWidth?: number;
  previewWidth?: number;
  previewHeight?: number;
  displayWidth?: number;
  displayHeight?: number;
  onBeforeChange?: () => void;
  onChange?: (id: string, patch: Partial<BoardLinkNode>) => void;
}
interface LinkDraft {
  url: string;
  title: string;
  description: string;
}

function LinkNodeComponent({
  id,
  data,
  selected,
}: NodeProps): React.ReactElement {
  const t = useUiText();
  const d = data as LinkNodeData;
  const [draft, setDraft] = useState<LinkDraft>({
    url: d.url,
    title: d.title ?? "",
    description: d.description ?? "",
  });
  const [addressDraft, setAddressDraft] = useState(d.url);
  const [addressInvalid, setAddressInvalid] = useState(false);
  const addressComposing = useRef(false);
  const addressFocused = useRef(false);
  useEffect(() => { setAddressDraft(d.url); setAddressInvalid(false); }, [d.url]);
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const [editing, setEditing] = useState(!normalizeCanvasLinkUrl(d.url));
  const [resizeWidth, setResizeWidth] = useState<number | null>(null);
  const [resizeHeight, setResizeHeight] = useState<number | null>(null);
  const [reload, setReload] = useState(0);
  const [interacting, setInteracting] = useState(false);
  const startButton = useRef<HTMLButtonElement>(null);
  const [frameState, setFrameState] = useState<"loading" | "loaded" | "slow" | "failed">(
    "loading",
  );
  const [failedIcon, setFailedIcon] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const urlInput = useRef<HTMLInputElement>(null);
  const source = normalizeCanvasLinkUrl(draft.url);
  const preview = !editing && d.viewMode !== "card" && Boolean(source);
  const icon = useSiteIcon(normalizeCanvasLinkUrl(d.url));
  const compatibility = d.previewEngine === "browser";
  const previewCheck = useSitePreviewCheck(source, preview && !compatibility, reload);
  const previewFailed = previewCheck.result?.status === "blocked" || previewCheck.result?.status === "unavailable" || frameState === "failed";
  const previewFailureTitle = previewCheck.result?.reason === "tls" ? t("网站证书验证失败")
    : previewCheck.result?.reason === "frame-policy" ? t("该网站不允许嵌入预览") : t("暂时无法加载网页");
  const previewFailureDetail = previewCheck.result?.reason === "tls" ? t("无法验证网站的 HTTPS 证书，请修复站点证书后重试。")
    : previewCheck.result?.reason === "frame-policy" ? t("请在浏览器中打开，或由站点管理员调整嵌入策略。")
    : t("请检查网址与网络连接，或在浏览器中打开。");

  useEffect(() => {
    setInteracting(false);
    if (!preview) return;
    setFrameState("loading");
    const timer = window.setTimeout(
      () =>
        setFrameState((current) => (current === "loading" ? "slow" : current)),
      12000,
    );
    return () => window.clearTimeout(timer);
  }, [preview, source, reload]);
  useEffect(() => {
    if (!selected) setInteracting(false);
  }, [selected]);
  const { schedule, finish, cancel } = useDebouncedNodeCommit(
    (value: LinkDraft) => d.onChange?.(id, value),
    undefined,
    d.onBeforeChange,
  );
  useEffect(() => {
    cancel();
    setDraft({
      url: d.url,
      title: d.title ?? "",
      description: d.description ?? "",
    });
  }, [cancel, d.url, d.title, d.description]);
  useEffect(() => {
    if (selected && editing) urlInput.current?.focus();
  }, [selected, editing]);
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 3000);
    return () => window.clearTimeout(timer);
  }, [notice]);
  const update = (patch: Partial<LinkDraft>): void => {
    const value = { ...draftRef.current, ...patch };
    draftRef.current = value;
    setDraft(value);
    schedule(value);
  };
  const done = (): void => {
    finish();
    if (source) setEditing(false);
  };
  const togglePreview = (): void => {
    if (!source) return;
    finish();
    d.onBeforeChange?.();
    setEditing(false);
    d.onChange?.(
      id,
      preview
        ? {
            viewMode: "card",
            previewWidth: d.displayWidth ?? 800,
            previewHeight: d.displayHeight ?? 560,
            displayWidth: d.cardWidth ?? 360,
            displayHeight: 216,
          }
        : {
            viewMode: "preview",
            cardWidth: d.displayWidth ?? 360,
            displayWidth: d.previewWidth ?? 800,
            displayHeight: d.previewHeight ?? 560,
          },
    );
  };
  const beginEditing = (): void => {
    if (preview) togglePreview();
    setEditing(true);
  };
  const navigateAddress = (): void => {
    if (addressComposing.current) return;
    const url = normalizeCanvasAddressInput(addressDraft);
    if (!url) { setAddressInvalid(true); return; }
    finish();
    d.onBeforeChange?.();
    const value = { ...draftRef.current, url };
    draftRef.current = value;
    setDraft(value);
    setAddressDraft(url);
    setAddressInvalid(false);
    setInteracting(false);
    d.onChange?.(id, { url, viewMode: "preview" });
    if (url === source) setReload(value => value + 1);
  };
  const host = source ? new URL(source).hostname : t("尚未填写链接");
  return (
    <section
      data-link-node=""
      data-selected={selected ? "true" : undefined}
      className="canvas-link-node"
      data-preview={preview ? "true" : undefined}
      tabIndex={0}
      aria-label={t("链接卡片")}
      style={{
        width: resizeWidth ?? d.displayWidth ?? (preview ? 800 : 360),
        minHeight: editing ? 292 : preview ? 320 : 180,
        height: editing ? undefined : (resizeHeight ?? d.displayHeight ?? (preview ? 560 : 216)),
      }}
      onDoubleClick={(e) => {
        e.stopPropagation();
        if (!preview) beginEditing();
      }}
      onKeyDown={(e) => {
        if (
          e.target === e.currentTarget &&
          (e.key === "Enter" || e.key === "F2")
        ) {
          e.preventDefault();
          e.stopPropagation();
          beginEditing();
          requestAnimationFrame(() => urlInput.current?.focus());
        }
      }}
    >
      <NodeToolbar
        isVisible={selected}
        position={Position.Top}
        offset={10}
        className="nodrag nopan nowheel"
      >
        <div
          role="toolbar"
          aria-label={t("链接操作")}
          className="canvas-text-toolbar"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            className="canvas-appearance-button"
            disabled={!source || !d.onChange}
            aria-label={preview ? t("切回卡片") : t("预览网页")}
            title={preview ? t("切回卡片") : t("预览网页")}
            onClick={togglePreview}
          >
            {preview ? (
              <RectangleHorizontal size={15} />
            ) : (
              <PanelTop size={15} />
            )}
          </button>
          {source ? (
            <a
              className="canvas-appearance-button"
              aria-label={t("打开链接")}
              title={t("打开链接")}
              href={source}
              target="_blank"
              rel="noopener noreferrer"
              onClick={finish}
            >
              <ExternalLink size={15} />
            </a>
          ) : (
            <button
              type="button"
              disabled
              className="canvas-appearance-button"
              aria-label={t("打开链接")}
            >
              <ExternalLink size={15} />
            </button>
          )}
          <button
            type="button"
            className="canvas-appearance-button"
            aria-label={t("编辑链接")}
            onClick={beginEditing}
          >
            <Pencil size={15} />
          </button>
          <button
            type="button"
            disabled={!source}
            className="canvas-appearance-button"
            aria-label={t("复制链接")}
            onClick={async () => {
              if (!source) return;
              try {
                await navigator.clipboard.writeText(source);
                setNotice(t("链接已复制"));
              } catch {
                setNotice(t("无法复制，请手动复制地址"));
              }
            }}
          >
            <Copy size={15} />
          </button>
        </div>
      </NodeToolbar>
      {editing ? (
        <div
          className="canvas-link-editor nodrag nopan nowheel"
          onPointerDown={(e) => e.stopPropagation()}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (
              e.key === "Enter" &&
              !e.nativeEvent.isComposing &&
              e.target instanceof HTMLInputElement
            ) {
              e.preventDefault();
              done();
            }
            if (e.key === "Escape" && !e.nativeEvent.isComposing) {
              finish();
              setEditing(false);
            }
          }}
        >
          <label>
            {t("网址")}
            <input
              ref={urlInput}
              type="url"
              aria-label={t("链接网址")}
              maxLength={2048}
              placeholder="https://"
              value={draft.url}
              onChange={(e) => update({ url: e.target.value })}
              onBlur={finish}
              aria-invalid={Boolean(draft.url.trim() && !source)}
            />
          </label>
          {draft.url.trim() && !source ? (
            <p className="canvas-color-error" role="status">
              {t("请输入完整的 HTTP 或 HTTPS 地址")}
            </p>
          ) : null}
          <label>
            {t("标题")}
            <input
              aria-label={t("链接标题")}
              maxLength={200}
              placeholder={t("给参考资料起个名字")}
              value={draft.title}
              onChange={(e) => update({ title: e.target.value })}
              onBlur={finish}
            />
          </label>
          <label>
            {t("说明")}
            <textarea
              aria-label={t("链接说明")}
              rows={3}
              maxLength={1000}
              placeholder={t("写下简短说明…")}
              value={draft.description}
              onChange={(e) => update({ description: e.target.value })}
              onBlur={finish}
            />
          </label>
          <button
            type="button"
            className="canvas-link-done"
            disabled={!source}
            onClick={done}
          >
            <Check size={14} />
            {t("完成")}
          </button>
        </div>
      ) : preview && source ? (
        <>
          <div className="canvas-link-web-heading">
            <div className="canvas-link-web-navigation nodrag nopan">
              <button type="button" title={t("刷新网页")} aria-label={t("刷新网页")} onClick={() => setReload(value => value + 1)}><RotateCw size={14} /></button>
            </div>
            <form className="canvas-link-address-form nodrag nopan nowheel" data-invalid={addressInvalid || undefined}
              onPointerDown={event => event.stopPropagation()} onDoubleClick={event => event.stopPropagation()}
              onSubmit={event => { event.preventDefault(); navigateAddress(); }}>
              <Globe2 aria-hidden size={14} />
              <input aria-label={t("网页地址")} title={addressInvalid ? t("请输入完整的 HTTP 或 HTTPS 地址") : source}
                type="text" inputMode="url" autoComplete="off" spellCheck={false} maxLength={2048}
                value={addressDraft} aria-invalid={addressInvalid} readOnly={!d.onChange}
                onChange={event => { setAddressDraft(event.target.value); setAddressInvalid(false); }}
                onFocus={event => { addressFocused.current = true; event.target.select(); }}
                onBlur={() => { addressFocused.current = false; }}
                onCompositionStart={() => { addressComposing.current = true; }} onCompositionEnd={() => { addressComposing.current = false; }}
                onKeyDown={event => {
                  event.stopPropagation();
                  if (event.key === "Escape" && !event.nativeEvent.isComposing) {
                    setAddressDraft(draftRef.current.url); setAddressInvalid(false); event.currentTarget.blur();
                  }
                }} />
              <button type="submit" disabled={!d.onChange} aria-label={t("打开此网址")} title={t("打开此网址")}><ArrowRight aria-hidden size={13} /></button>
            </form>
            <div
              className="canvas-link-web-actions nodrag nopan"
              onDoubleClick={(e) => e.stopPropagation()}
            >
              {interacting ? (
                <button
                  type="button"
                  title={t("退出网页操作")}
                  aria-label={t("退出网页操作")}
                  onClick={() => {
                    setInteracting(false);
                    requestAnimationFrame(() => startButton.current?.focus({ preventScroll: true }));
                  }}
                >
                  <Pause size={14} />
                </button>
              ) : null}
              <button
                type="button"
                title={t("切回卡片")}
                aria-label={t("切回卡片")}
                onClick={togglePreview}
              >
                <RectangleHorizontal size={14} />
              </button>
            </div>
          </div>
          <div
            className={`canvas-link-web-body${interacting ? " nodrag nopan nowheel" : ""}`}
            data-interacting={interacting || undefined}
            onDoubleClick={(e) => e.stopPropagation()}
          >
            {compatibility && source ? <Suspense fallback={null}><LinkCompatibilityPreview source={source} reload={reload} interacting={interacting} onStart={() => setInteracting(true)} onNavigate={url => { if (!addressFocused.current) setAddressDraft(url); }} /></Suspense> : previewFailed ? (
              <div className="canvas-link-web-error nodrag nopan nowheel" role="status">
                <Link2 aria-hidden size={26} />
                <strong>{previewFailureTitle}</strong>
                <p>{previewFailureDetail}</p>
                {previewCheck.result?.reason === "frame-policy" && d.onChange ? <button type="button" onClick={() => { finish(); d.onBeforeChange?.(); d.onChange?.(id, { previewEngine: "browser" }); }}>{t("兼容预览")}</button> : null}
                <button type="button" onClick={() => setReload(value => value + 1)}>{t("重试预览")}</button>
              </div>
            ) : <>
            {frameState === "loading" ? (
              <div className="canvas-link-web-status" role="status">
                {t("正在载入网页…")}
              </div>
            ) : null}
            <div className="canvas-link-web-frame" inert={!interacting} aria-hidden={!interacting || undefined}>
              <iframe
                key={`${source}:${reload}`}
                title={t("网页预览：{{ui:0}}", [draft.title.trim() || host])}
                src={source}
                loading="eager"
                sandbox="allow-scripts allow-forms"
                allow="camera 'none'; microphone 'none'; geolocation 'none'; clipboard-read 'none'; clipboard-write 'none'"
                referrerPolicy="no-referrer"
                tabIndex={interacting ? 0 : -1}
                onLoad={() => setFrameState("loaded")}
                onError={() => setFrameState("failed")}
                style={{
                  pointerEvents: !interacting || resizeWidth !== null ? "none" : undefined,
                }}
              />
            </div>
            {!interacting ? (
              <div className="canvas-link-web-mask">
                <button
                  ref={startButton}
                  type="button"
                  className="canvas-link-web-start nodrag nopan nowheel"
                  title={t("开始操作网页")}
                  aria-label={t("开始操作网页")}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => { e.stopPropagation(); setInteracting(true); }}
                >
                  <Play aria-hidden size={24} fill="currentColor" />
                </button>
              </div>
            ) : null}
            </>}

          </div>
          <div
            className="canvas-link-web-footer nodrag nopan nowheel"
            onDoubleClick={(e) => e.stopPropagation()}
          >
            <span role={frameState === "slow" ? "status" : undefined}>
              {compatibility ? t("兼容预览") : frameState === "slow"
                ? t("网页暂未响应")
                : t("页面空白或无法操作？")}
            </span>
            {compatibility ? <button type="button" className="canvas-link-compatibility-exit" onClick={() => { d.onBeforeChange?.(); d.onChange?.(id, { previewEngine: "iframe" }); setInteracting(false); }}>{t("普通预览")}</button> : null}
            <a
              href={source}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
            >
              {t("在浏览器打开")}
            </a>
          </div>
        </>
      ) : (
        <div className="canvas-link-preview">
          <div className="canvas-link-heading">
            <span className="canvas-link-symbol">
              {icon && failedIcon !== icon ? (
                <img
                  src={icon}
                  alt=""
                  draggable={false}
                  onError={() => setFailedIcon(icon)}
                />
              ) : (
                <Link2 size={20} aria-hidden />
              )}
            </span>
            <div>
              <h3>{draft.title.trim() || host}</h3>
              <span>{t("参考链接")}</span>
            </div>
          </div>
          <p className="canvas-link-description">
            {draft.description || t("双击补充链接说明")}
          </p>
          {source ? (
            <a
              className="canvas-link-address nodrag nopan"
              title={draft.url}
              href={source}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => {
                e.stopPropagation();
                finish();
              }}
              onDoubleClick={(e) => e.stopPropagation()}
            >
              {draft.url}
            </a>
          ) : (
            <div className="canvas-link-address" title={draft.url}>
              {draft.url || t("双击填写链接")}
            </div>
          )}
        </div>
      )}
      {notice ? (
        <span className="canvas-link-notice" role="status">
          {notice}
        </span>
      ) : null}
      {!editing && d.onChange ? (
        <NodeResizeControl
          position="bottom-right"
          keepAspectRatio={false}
          className={`group image-node-resize-handle${selected ? " is-visible" : ""}`}
          minWidth={preview ? 360 : 240}
          minHeight={preview ? 320 : 180}
          maxWidth={preview ? 1600 : 1200}
          maxHeight={1200}
          onResizeStart={(_event, size) => {
            setResizeWidth(size.width);
            setResizeHeight(size.height);
            finish();
            d.onBeforeChange?.();
          }}
          onResize={(_e, size) => {
            setResizeWidth(size.width);
            setResizeHeight(size.height);
          }}
          onResizeEnd={(_e, size) => {
            setResizeWidth(null);
            setResizeHeight(null);
            d.onChange?.(id, {
              ...(preview
                ? {
                    previewWidth: Math.round(size.width),
                    previewHeight: Math.round(size.height),
                  }
                : {}),
              displayWidth: Math.round(size.width),
              displayHeight: Math.round(size.height),
            });
          }}
        >
          <span aria-hidden className="absolute bottom-1 right-1 h-3.5 w-3.5 scale-75 rounded-[4px] bg-[#e8e8e4]/0 transition-[background-color,transform] duration-200 group-hover:scale-100 group-hover:bg-[#e8e8e4]/80 group-active:scale-90 motion-reduce:transition-none dark:group-hover:bg-accent" />
          <span aria-hidden className="relative h-2.5 w-2.5 origin-bottom-right rounded-br-[7px] border-b-[1.5px] border-r-[1.5px] border-current" />
        </NodeResizeControl>
      ) : null}
    </section>
  );
}
export const LinkNode = memo(LinkNodeComponent);
