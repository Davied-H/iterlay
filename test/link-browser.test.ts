import { EventEmitter } from "node:events";
import type { BrowserWindow, BrowserWindowConstructorOptions, WebContents } from "electron";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LinkBrowserService } from "../electron/link-browser";

class FakeWindow extends EventEmitter {
  dead = false;
  url = "";
  webContents = Object.assign(new EventEmitter(), {
    session: Object.assign(new EventEmitter(), { setPermissionRequestHandler: vi.fn(), setPermissionCheckHandler: vi.fn() }),
    setAudioMuted: vi.fn(), setFrameRate: vi.fn(), setZoomFactor: vi.fn(), focus: vi.fn(),
    getURL: () => this.url, isLoading: () => false,
    loadURL: vi.fn(async (url: string) => { this.url = url; }), setWindowOpenHandler: vi.fn(),
    insertText: vi.fn(async () => undefined), sendInputEvent: vi.fn()
  });
  setContentSize = vi.fn();
  isDestroyed() { return this.dead; }
  destroy() { this.dead = true; this.emit("closed"); }
}
const services: LinkBrowserService[] = [];
afterEach(() => { services.forEach(service => service.dispose()); services.length = 0; vi.useRealTimers(); });
function fixture(now?: () => number) {
  const windows: FakeWindow[] = [];
  const options: BrowserWindowConstructorOptions[] = [];
  const service = new LinkBrowserService({ workbenchOrigin: "http://127.0.0.1:5180", now, factory: value => {
    options.push(value); const window = new FakeWindow(); windows.push(window); return window as unknown as BrowserWindow;
  } }); services.push(service);
  const owner = Object.assign(new EventEmitter(), { id: 1 });
  const create = () => service.create(owner as unknown as Pick<WebContents, "id" | "once">, "https://homepage.example:31243/", { width: 800, height: 500, pixelRatio: 2 });
  return { windows, options, service, owner, create };
}
describe("画板内兼容浏览器", () => {
  it("后台高分辨率渲染、无损PNG按需编码，坐标按同倍率映射", async () => {
    const f = fixture(); const { id } = f.create(); const window = f.windows[0];
    expect(f.options[0]).toMatchObject({ show: false, width: 1600, height: 1000, webPreferences: { offscreen: true, sandbox: true, nodeIntegration: false, zoomFactor: 2 } });
    expect(f.options[0].webPreferences?.preload).toBeUndefined();
    const image = { isEmpty: () => false, toPNG: vi.fn(() => Buffer.from("png")) };
    window.webContents.emit("paint", {}, {}, image);
    expect(image.toPNG).not.toHaveBeenCalled();
    const frame = f.service.frame(1, id, -1, { width: 800, height: 500, pixelRatio: 2 }, true);
    expect(frame.image).toBe("data:image/png;base64,cG5n");
    expect(f.service.frame(1, id, frame.sequence, { width: 800, height: 500, pixelRatio: 2 }, true).image).toBeUndefined();
    expect(image.toPNG).toHaveBeenCalledOnce();
    await f.service.input(1, id, { type: "mouseDown", x: 100, y: 50 });
    expect(window.webContents.sendInputEvent).toHaveBeenCalledWith(expect.objectContaining({ type: "mouseDown", x: 200, y: 100 }));
    await f.service.input(1, id, { type: "text", text: "中文" });
    expect(window.webContents.insertText).toHaveBeenCalledWith("中文");
  });
  it("隔离所有者、禁止工作台/非网页跳转，关闭时释放会话", async () => {
    const f = fixture(); const { id } = f.create();
    expect(() => f.service.frame(2, id, -1, { width: 800, height: 500 }, true)).toThrow("已关闭");
    f.service.close(2, id); expect(f.windows[0].dead).toBe(false);
    for (const url of ["file:///tmp/test.html", "javascript:alert(1)", "http://127.0.0.1:5180/"]) {
      expect(() => f.service.create(f.owner as unknown as WebContents, url, { width: 800, height: 500 })).toThrow();
    }
    await expect(f.service.input(1, id, { type: "eval", code: "process.exit()" })).rejects.toThrow();
    f.owner.emit("destroyed"); expect(f.windows[0].dead).toBe(true);
  });
  it("限制同时运行数量，失联会话到期回收", () => {
    vi.useFakeTimers(); let now = 0;
    const f = fixture(() => now);
    for (let i = 0; i < 4; i++) f.create();
    expect(() => f.create()).toThrow("最多同时打开4个");
    now = 46_000; vi.advanceTimersByTime(10_000);
    expect(f.windows.every(window => window.dead)).toBe(true);
    expect(() => f.create()).not.toThrow();
  });
});
