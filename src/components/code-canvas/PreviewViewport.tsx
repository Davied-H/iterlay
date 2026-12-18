import { useUiText } from "@/i18n";
import { useEffect, useRef, useState, type RefObject } from "react";

export function PreviewViewport({ frame, runKey, visible, width, height, mode = "responsive" }: {
  frame: RefObject<HTMLIFrameElement | null>;
  runKey: number;
  visible: boolean;
  width: number;
  height: number;
  mode?: "responsive" | "device";
}) {
  const uiText = useUiText();
  const host = useRef<HTMLDivElement>(null);
  const [bounds, setBounds] = useState({ width: 0, height: 0 });
  const responsive = mode === "responsive";
  useEffect(() => {
    const element = host.current;
    if (!element) return;
    const resize = () => {
      // 读取布局尺寸，不把画板的整体缩放误算成网页viewport。
      if (!element.clientWidth || !element.clientHeight) return;
      const next = { width: element.clientWidth, height: element.clientHeight };
      setBounds(current => current.width === next.width && current.height === next.height ? current : next);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(element);
    resize();
    return () => observer.disconnect();
  }, [visible]);
  const scale = bounds.width && bounds.height
    ? Math.min(1, Math.max(1, bounds.width - 24) / width, Math.max(1, bounds.height - 24) / height) : 1;
  return <div ref={host} hidden={!visible} className="code-canvas__preview-stage" data-preview-mode={mode}>
    <div className="code-canvas__device-frame" style={responsive ? { width: "100%", height: "100%", boxShadow: "none" } : { width: width * scale, height: height * scale }}>
      <iframe key={runKey} ref={frame} title={uiText("Canvas 沙盒预览")} sandbox="allow-scripts" allow="camera 'none'; microphone 'none'; geolocation 'none'; clipboard-read 'none'; clipboard-write 'none'" referrerPolicy="no-referrer" src={`${import.meta.env.BASE_URL}code-sandbox/index.html`} style={responsive ? { width: "100%", height: "100%", transform: "none" } : { width, height, transform: `scale(${scale})`, transformOrigin: "top left" }} />
    </div>
    <span className="code-canvas__preview-scale">{responsive ? `${bounds.width} × ${bounds.height} · ${uiText("自适应")}` : `${width} × ${height} · ${Math.round(scale * 100)}%`}</span>
  </div>;
}
