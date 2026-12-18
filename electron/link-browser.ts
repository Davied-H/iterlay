import { BrowserWindow, type BrowserWindowConstructorOptions, type NativeImage, type WebContents } from "electron";
import { createHash, randomUUID } from "node:crypto";
import { normalizeCanvasLinkUrl } from "../shared/canvas-link.js";
import { normalizeLinkBrowserSize, type LinkBrowserFrame, type LinkBrowserInput, type LinkBrowserSize } from "../shared/link-browser.js";

interface PreviewSession {
  owner: number;
  window: BrowserWindow;
  size: LinkBrowserSize;
  sequence: number;
  image?: string;
  pendingImage?: NativeImage;
  error?: string;
  lastUsed: number;
}
type Owner = Pick<WebContents, "id" | "once">;

/** 独立顶层WebContents在本机离屏渲染，远端页面不持有工作台preload或IPC。 */
export class LinkBrowserService {
  private readonly sessions = new Map<string, PreviewSession>();
  private readonly owners = new Set<number>();
  private readonly configured = new WeakSet<object>();
  private readonly timer: ReturnType<typeof setInterval>;
  constructor(private readonly options: {
    workbenchOrigin?: string;
    factory?: (options: BrowserWindowConstructorOptions) => BrowserWindow;
    now?: () => number;
  } = {}) {
    this.timer = setInterval(() => {
      for (const [id, entry] of this.sessions) if (this.now() - entry.lastUsed > 45_000) this.close(entry.owner, id);
    }, 10_000);
    this.timer.unref();
  }
  private now(): number { return this.options.now?.() ?? Date.now(); }
  private normalizeUrl(input: unknown): string {
    const url = typeof input === "string" && normalizeCanvasLinkUrl(input);
    if (!url || new URL(url).origin === this.options.workbenchOrigin) throw new Error("兼容预览仅支持独立网站的 HTTP/HTTPS 地址。");
    return url;
  }
  create(owner: Owner, input: unknown, dimensions: unknown): { id: string } {
    const url = this.normalizeUrl(input);
    const size = normalizeLinkBrowserSize(dimensions);
    if (this.sessions.size >= 4) throw new Error("最多同时打开4个兼容预览，请先关闭一个。");
    const partition = `persist:iterlay-link-${createHash("sha256").update(new URL(url).origin).digest("hex").slice(0, 24)}`;
    const window = (this.options.factory ?? (settings => new BrowserWindow(settings)))({
      width: Math.round(size.width * size.pixelRatio!), height: Math.round(size.height * size.pixelRatio!), show: false, frame: false, useContentSize: true,
      webPreferences: { partition, zoomFactor: size.pixelRatio, offscreen: true, contextIsolation: true, sandbox: true, nodeIntegration: false, webSecurity: true, backgroundThrottling: false, devTools: false }
    });
    const entry: PreviewSession = { owner: owner.id, window, size, sequence: 0, lastUsed: this.now() };
    const id = randomUUID();
    this.sessions.set(id, entry);
    if (!this.owners.has(owner.id)) {
      this.owners.add(owner.id);
      owner.once("destroyed", () => {
        for (const [key, value] of this.sessions) if (value.owner === owner.id) this.close(owner.id, key);
        this.owners.delete(owner.id);
      });
    }
    const contents = window.webContents;
    if (!this.configured.has(contents.session)) {
      this.configured.add(contents.session);
      contents.session.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));
      contents.session.setPermissionCheckHandler(() => false);
      contents.session.on("will-download", event => event.preventDefault());
    }
    contents.setAudioMuted(true);
    contents.setFrameRate(4);
    contents.on("paint", (_event, _dirty, image: NativeImage) => {
      if (image.isEmpty()) return;
      entry.pendingImage = image;
      entry.sequence++;
    });
    const guard = (event: { preventDefault(): void }, target: string): void => {
      try { this.normalizeUrl(target); }
      catch { event.preventDefault(); entry.error = "该跳转地址不支持兼容预览。"; }
    };
    contents.on("will-navigate", guard);
    contents.on("will-redirect", guard);
    contents.setWindowOpenHandler(({ url: target }) => {
      try { void contents.loadURL(this.normalizeUrl(target)).catch(() => undefined); } catch { /* 不打开非网页协议。 */ }
      return { action: "deny" };
    });
    contents.on("did-start-loading", () => { entry.error = undefined; });
    contents.on("did-fail-load", (_event, code, description, _url, mainFrame) => {
      if (mainFrame && code !== -3) entry.error = `网页加载失败：${description}`;
    });
    window.on("closed", () => this.sessions.delete(id));
    void contents.loadURL(url).catch(() => { if (!entry.error) entry.error = "网页加载失败，请重试。"; });
    return { id };
  }
  private get(owner: number, input: unknown): PreviewSession {
    const entry = typeof input === "string" ? this.sessions.get(input) : undefined;
    if (!entry || entry.owner !== owner || entry.window.isDestroyed()) throw new Error("兼容预览已关闭，请重新打开。");
    entry.lastUsed = this.now();
    return entry;
  }
  frame(owner: number, id: unknown, after: unknown, dimensions: unknown, active: unknown): LinkBrowserFrame {
    const entry = this.get(owner, id);
    const size = normalizeLinkBrowserSize(dimensions);
    if (size.width !== entry.size.width || size.height !== entry.size.height || size.pixelRatio !== entry.size.pixelRatio) {
      entry.size = size;
      entry.window.setContentSize(Math.round(size.width * size.pixelRatio!), Math.round(size.height * size.pixelRatio!));
      entry.window.webContents.setZoomFactor(size.pixelRatio!);
    }
    entry.window.webContents.setFrameRate(active === true ? 12 : 4);
    if (after !== entry.sequence && entry.pendingImage) {
      entry.image = `data:image/png;base64,${entry.pendingImage.toPNG().toString("base64")}`;
      entry.pendingImage = undefined;
    }
    return { ...entry.size, sequence: entry.sequence, image: after === entry.sequence ? undefined : entry.image,
      url: entry.window.webContents.getURL(), loading: entry.window.webContents.isLoading(), error: entry.error };
  }
  async input(owner: number, id: unknown, raw: unknown): Promise<void> {
    const entry = this.get(owner, id);
    const input = raw as LinkBrowserInput | null;
    if (!input || typeof input !== "object") throw new Error("网页操作参数无效。");
    const contents = entry.window.webContents;
    contents.focus();
    if (input.type === "text") {
      if (typeof input.text !== "string" || input.text.length > 8192) throw new Error("网页输入文字过长。");
      await contents.insertText(input.text); return;
    }
    if (input.type === "key") {
      if (typeof input.key !== "string" || input.key.length > 40 || !Array.isArray(input.modifiers ?? []) || (input.modifiers ?? []).some(key => !["shift", "control", "alt", "meta"].includes(key))) throw new Error("网页按键无效。");
      contents.sendInputEvent({ type: "keyDown", keyCode: input.key, modifiers: input.modifiers });
      contents.sendInputEvent({ type: "keyUp", keyCode: input.key, modifiers: input.modifiers }); return;
    }
    if (!["mouseMove", "mouseDown", "mouseUp", "wheel"].includes(input.type) || !("x" in input) || !Number.isFinite(input.x) || !Number.isFinite(input.y)) throw new Error("网页指针参数无效。");
    const scale = entry.size.pixelRatio ?? 1;
    const point = { x: Math.round(Math.max(0, Math.min(entry.size.width - 1, input.x)) * scale), y: Math.round(Math.max(0, Math.min(entry.size.height - 1, input.y)) * scale) };
    if (input.type === "wheel") {
      if (!Number.isFinite(input.deltaX) || !Number.isFinite(input.deltaY)) throw new Error("网页滚动参数无效。");
      const clamp = (value: number) => Math.round(Math.max(-2000, Math.min(2000, value)));
      contents.sendInputEvent({ type: "mouseWheel", ...point, deltaX: clamp(input.deltaX), deltaY: clamp(input.deltaY) }); return;
    }
    if (input.button !== undefined && !["left", "middle", "right"].includes(input.button)) throw new Error("网页鼠标按键无效。");
    contents.sendInputEvent({ type: input.type, ...point, button: input.button ?? "left", clickCount: input.clickCount === 2 ? 2 : 1 });
  }
  close(owner: number, id: unknown): void {
    const entry = typeof id === "string" ? this.sessions.get(id) : undefined;
    if (!entry || entry.owner !== owner) return;
    this.sessions.delete(String(id));
    if (!entry.window.isDestroyed()) entry.window.destroy();
  }
  dispose(): void {
    clearInterval(this.timer);
    for (const [id, entry] of this.sessions) this.close(entry.owner, id);
  }
}
