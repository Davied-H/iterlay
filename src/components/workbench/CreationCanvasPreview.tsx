import { useEffect, useMemo, useRef, useState } from "react";
import { Code2, Loader2, Play, RotateCw, Square } from "lucide-react";
import type { BoardCanvasNode } from "@shared/types";
import { PreviewViewport } from "../code-canvas/PreviewViewport";
import "../code-canvas/code-canvas.css";
import { useUiText } from "@/i18n";

/** Uses the existing opaque-origin sandbox, never the host window or preload. */
export function CreationCanvasPreview({ node }: { node: BoardCanvasNode }): React.ReactElement {
  const uiText = useUiText();
  const runtimeKey = useMemo(() => ({ id: node.id, code: node.code, framework: node.framework, key: crypto.randomUUID() }), [node.id, node.code, node.framework]);
  const textRef = useRef(uiText);
  textRef.current = uiText;
  const frame = useRef<HTMLIFrameElement>(null);
  const [tab, setTab] = useState<"preview" | "code">("preview");
  const [revision, setRevision] = useState(0);
  const [running, setRunning] = useState(true);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState("");
  const [device, setDevice] = useState("responsive");
  useEffect(() => {
    if (!running) return;
    setStatus("loading"); setError("");
    const timer = window.setTimeout(() => { setStatus("error"); setError(textRef.current("预览启动超时，请重新运行。")); }, 15_000);
    const receive = (event: MessageEvent): void => {
      if (event.source !== frame.current?.contentWindow || event.data?.source !== "iterlay-code-sandbox") return;
      if (event.data.type === "ready") frame.current?.contentWindow?.postMessage({ source: "iterlay-code-host", code: runtimeKey.code, framework: runtimeKey.framework }, "*");
      if (event.data.type === "running") { window.clearTimeout(timer); setStatus("ready"); }
      if (event.data.type === "error") { window.clearTimeout(timer); setStatus("error"); setError(String(event.data.message).slice(0, 4000)); }
    };
    window.addEventListener("message", receive);
    return () => { window.clearTimeout(timer); window.removeEventListener("message", receive); };
  }, [runtimeKey, revision, running]);
  return <section className="creation-canvas-preview" aria-label={uiText("Canvas 预览")}>
    <div className="creation-preview-controls">
      <div role="tablist" aria-label={uiText("Canvas 视图")}>
        {(["preview", "code"] as const).map(item => <button type="button" role="tab" key={item} aria-selected={tab === item} onClick={() => setTab(item)}>{uiText(item === "preview" ? "预览" : "代码")}</button>)}
      </div>
      <select aria-label={uiText("预览设备尺寸")} value={device} onChange={event => setDevice(event.target.value)}>
        <option value="responsive">{uiText("自适应")}</option><option value="390">{uiText("手机")}</option><option value="768">{uiText("平板")}</option><option value="1280">{uiText("桌面")}</option>
      </select>
      <button type="button" aria-label={uiText("重新运行")} title={uiText("重新运行")} onClick={() => { setRevision(value => value + 1); setRunning(true); }}><RotateCw size={14} /></button>
      <button type="button" aria-label={uiText(running ? "停止运行" : "运行")} title={uiText(running ? "停止运行" : "运行")} onClick={() => setRunning(value => !value)}>{running ? <Square size={13} /> : <Play size={14} />}</button>
    </div>
    <div className="creation-canvas-stage" hidden={tab !== "preview"}>
      {running ? <PreviewViewport key={runtimeKey.key} frame={frame} runKey={revision} visible={tab === "preview"}
        mode={device === "responsive" ? "responsive" : "device"} width={device === "responsive" ? 1280 : Number(device)} height={device === "390" ? 844 : device === "768" ? 1024 : 800} />
        : <div className="creation-artifact-unavailable"><Code2 size={24} /><span>{uiText("预览已停止")}</span><button type="button" onClick={() => setRunning(true)}>{uiText("运行")}</button></div>}
      {running && status === "loading" ? <div className="creation-preview-loading" role="status"><Loader2 size={16} className="animate-spin motion-reduce:animate-none" />{uiText("正在启动预览…")}</div> : null}
      {running && status === "error" ? <div className="creation-preview-error" role="alert"><pre>{error}</pre><button type="button" onClick={() => setRevision(value => value + 1)}>{uiText("重新运行")}</button></div> : null}
    </div>
    <pre className="creation-canvas-source" hidden={tab !== "code"} tabIndex={0}><code>{node.code}</code></pre>
  </section>;
}
