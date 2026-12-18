// @vitest-environment jsdom
import { act, createElement, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ReactFlow, type Node } from "@xyflow/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import appearanceCss from "@/components/canvas/canvas-appearance.css?raw";
import { TextNode } from "@/components/canvas/TextNode";
import { LinkNode } from "@/components/canvas/LinkNode";
import { CANVAS_EDITOR_FLUSH_EVENT } from "../shared/types";

// 节点交互测试直接使用已加载的动画组件，分包加载由独立用例覆盖。
vi.mock("@/components/canvas/CanvasNodeToolbar", async () => {
  const { CanvasNodeToolbarMotion } = await import("@/components/canvas/CanvasNodeToolbarMotion");
  return { CanvasNodeToolbar: CanvasNodeToolbarMotion };
});
(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver = class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};
let root: Root | undefined;
let host: HTMLElement | undefined;
afterEach(async () => {
  if (root) await act(async () => root?.unmount());
  host?.remove();
  root = undefined;
  host = undefined;
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
function render(node: Node): void {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() =>
    root!.render(
      createElement(ReactFlow, {
        nodes: [node],
        edges: [],
        nodeTypes: { noteNode: TextNode, linkNode: LinkNode },
      }),
    ),
  );
}
function input(label: string, value: string): void {
  const e = document.querySelector<HTMLInputElement | HTMLTextAreaElement>(
    `[aria-label="${label}"]`,
  )!;
  const proto =
    e.tagName === "TEXTAREA"
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(e, value);
  e.dispatchEvent(new Event("input", { bubbles: true }));
}
const base = { id: "n", position: { x: 0, y: 0 }, selected: true };

describe("便签交互", () => {
  it("手动便签在退出编辑与重载后不反复增高", async () => {
    const css = document.createElement("style");
    css.textContent = appearanceCss;
    document.head.append(css);
    vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockImplementation(
      function (this: HTMLElement) {
        if (this.classList.contains("canvas-plain-text__content")) {
          return getComputedStyle(this).minHeight.endsWith("%") ? 360 : 27;
        }
        return 0;
      },
    );
    const onHeightChange = vi.fn();
    const node: Node = {
      ...base,
      type: "noteNode",
      data: {
        presentation: "note",
        title: "备注",
        text: "正文",
        heightMode: "manual",
        displayHeight: 360,
        onHeightChange,
      },
    };
    try {
      render(node);
      expect(onHeightChange).not.toHaveBeenCalled();
      act(() =>
        document
          .querySelector(".canvas-note-text")!
          .dispatchEvent(new MouseEvent("dblclick", { bubbles: true })),
      );
      act(() =>
        document
          .querySelector<HTMLTextAreaElement>('[aria-label="文字内容"]')!
          .blur(),
      );
      expect(onHeightChange).not.toHaveBeenCalled();
      await act(async () => root?.unmount());
      host?.remove();
      root = undefined;
      host = undefined;
      render(node);
      expect(onHeightChange).not.toHaveBeenCalled();
      expect(
        document.querySelector<HTMLElement>(".canvas-note-text")!.style.height,
      ).toBe("360px");
    } finally {
      css.remove();
    }
  });

  it("呈现标题、底色和手动高度，保存未失焦的标题正文", () => {
    const onChange = vi.fn(),
      onStyleChange = vi.fn();
    render({
      ...base,
      type: "noteNode",
      data: {
        presentation: "note",
        title: "便签",
        text: "",
        backgroundColor: "#171717",
        heightMode: "manual",
        displayHeight: 360,
        onChange,
        onStyleChange,
      },
    });
    const note = document.querySelector<HTMLElement>(".canvas-note-text")!;
    expect(note.style.height).toBe("360px");
    expect(note.style.color).toBe("rgb(247, 244, 233)");
    act(() => {
      input("便签标题", "本轮重点");
      input("文字内容", "统一卡片底色");
    });
    act(() => window.dispatchEvent(new Event(CANVAS_EDITOR_FLUSH_EVENT)));
    expect(onChange).toHaveBeenCalledWith("n", "统一卡片底色");
    expect(onStyleChange).toHaveBeenCalledWith(
      "n",
      { title: "本轮重点" },
      false,
    );
  });
});

describe("链接卡片交互", () => {
  it("合并连续输入字段并在保存前提交，输入时不打开网页", () => {
    const onChange = vi.fn();
    render({
      ...base,
      type: "linkNode",
      data: { url: "", title: "", description: "", onChange },
    });
    act(() => {
      input("链接网址", "https://example.com/docs");
      input("链接标题", "参考资料");
      input("链接说明", "这份资料要保留");
    });
    act(() => window.dispatchEvent(new Event(CANVAS_EDITOR_FLUSH_EVENT)));
    expect(onChange).toHaveBeenLastCalledWith("n", {
      url: "https://example.com/docs",
      title: "参考资料",
      description: "这份资料要保留",
    });
    const open = document.querySelector<HTMLAnchorElement>(
      '[aria-label="打开链接"]',
    )!;
    expect(open.href).toBe("https://example.com/docs");
    expect(open.target).toBe("_blank");
    expect(open.rel).toContain("noopener");
  });
  it("无效地址保留草稿且无法执行打开", () => {
    const onChange = vi.fn();
    render({ ...base, type: "linkNode", data: { url: "", onChange } });
    act(() => input("链接网址", "javascript:alert(1)"));
    act(() => window.dispatchEvent(new Event(CANVAS_EDITOR_FLUSH_EVENT)));
    expect(onChange).toHaveBeenLastCalledWith(
      "n",
      expect.objectContaining({ url: "javascript:alert(1)" }),
    );
    expect(
      document.querySelector<HTMLButtonElement>('[aria-label="打开链接"]')
        ?.disabled,
    ).toBe(true);
    expect(
      document
        .querySelector<HTMLInputElement>('[aria-label="链接网址"]')
        ?.getAttribute("aria-invalid"),
    ).toBe("true");
  });
  it("只在主动点击时复制已校验地址", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });
    render({
      ...base,
      type: "linkNode",
      data: {
        url: "https://example.com/ref",
        title: "参考",
        description: "说明",
        viewMode: "card",
      },
    });
    expect(writeText).not.toHaveBeenCalled();
    await act(async () =>
      document
        .querySelector<HTMLButtonElement>('[aria-label="复制链接"]')!
        .click(),
    );
    expect(writeText).toHaveBeenCalledWith("https://example.com/ref");
    expect(document.querySelector('[role="status"]')?.textContent).toBe(
      "链接已复制",
    );
  });
});

describe("链接网站图标与内嵌预览", () => {
  function controlled(data: Record<string, unknown>, changed = vi.fn()): void {
    function Harness(): React.ReactElement {
      const [current, setCurrent] = useState(data);
      return createElement(ReactFlow, {
        nodes: [
          {
            ...base,
            type: "linkNode",
            data: {
              ...current,
              onChange: (id: string, patch: Record<string, unknown>) => {
                changed(id, patch);
                setCurrent((value) => ({ ...value, ...patch }));
              },
            },
          },
        ],
        edges: [],
        nodeTypes: { linkNode: LinkNode },
      });
    }
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    act(() => root!.render(createElement(Harness)));
  }

  it("有效链接默认预览，地址栏只在提交时导航并拒绝非法协议", () => {
    const changed = vi.fn();
    controlled({ url: "https://address.example/original" }, changed);
    const originalFrame = document.querySelector("iframe")!;
    expect(originalFrame).not.toBeNull();
    expect(document.querySelector<HTMLInputElement>('[aria-label="网页地址"]')?.value).toBe("https://address.example/original");
    act(() => input("网页地址", "next.example/docs"));
    expect(document.querySelector("iframe")).toBe(originalFrame);
    expect(changed).not.toHaveBeenCalled();
    act(() => document.querySelector(".canvas-link-address-form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
    expect(document.querySelector("iframe")?.src).toBe("https://next.example/docs");
    expect(changed).toHaveBeenCalledWith("n", expect.objectContaining({ url: "https://next.example/docs", viewMode: "preview" }));
    const loaded = document.querySelector("iframe");
    act(() => input("网页地址", "javascript:alert(1)"));
    act(() => document.querySelector(".canvas-link-address-form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
    expect(document.querySelector("iframe")).toBe(loaded);
    expect(document.querySelector('[aria-label="网页地址"]')?.getAttribute("aria-invalid")).toBe("true");
    act(() => document.querySelector('[aria-label="网页地址"]')!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
    expect(document.querySelector<HTMLInputElement>('[aria-label="网页地址"]')?.value).toBe("https://next.example/docs");
  });

  it("预览默认阻止网页交互，只有播放按钮能进入操作且不重新载入网页", () => {
    const changed = vi.fn();
    controlled({ url: "https://masked-preview.example/", viewMode: "preview" }, changed);
    const frame = document.querySelector("iframe")!;
    const body = document.querySelector(".canvas-link-web-body")!;
    const frameContainer = document.querySelector(".canvas-link-web-frame")!;
    const start = document.querySelector<HTMLButtonElement>('[aria-label="开始操作网页"]')!;
    expect(start).not.toBeNull();
    expect(frameContainer.hasAttribute("inert")).toBe(true);
    expect(frameContainer.getAttribute("aria-hidden")).toBe("true");
    expect(frame.tabIndex).toBe(-1);
    expect(frame.style.pointerEvents).toBe("none");
    expect(body.classList.contains("nodrag")).toBe(false);
    act(() => {
      frame.dispatchEvent(new Event("load"));
      document.querySelector<HTMLElement>(".canvas-link-web-mask")!.click();
    });
    expect(document.querySelector(".canvas-link-web-mask")).not.toBeNull();
    changed.mockClear();
    act(() => start.click());
    expect(document.querySelector(".canvas-link-web-mask")).toBeNull();
    expect(frameContainer.hasAttribute("inert")).toBe(false);
    expect(frameContainer.hasAttribute("aria-hidden")).toBe(false);
    expect(frame.tabIndex).toBe(0);
    expect(frame.style.pointerEvents).toBe("");
    expect(body.classList.contains("nodrag")).toBe(true);
    expect(body.classList.contains("nowheel")).toBe(true);
    act(() => document.querySelector<HTMLButtonElement>('[aria-label="退出网页操作"]')!.click());
    expect(document.querySelector(".canvas-link-web-mask")).not.toBeNull();
    expect(frameContainer.hasAttribute("inert")).toBe(true);
    expect(frame.tabIndex).toBe(-1);
    expect(document.querySelector("iframe")).toBe(frame);
    expect(changed).not.toHaveBeenCalled();
  });

  it("刷新及重新进入预览均恢复遮罩，操作状态不随预览模式保存", () => {
    controlled({ url: "https://reset-preview.example/", viewMode: "preview" });
    const play = () => act(() => document.querySelector<HTMLButtonElement>('[aria-label="开始操作网页"]')!.click());
    play();
    const frame = document.querySelector("iframe")!;
    act(() => document.querySelector<HTMLButtonElement>('[aria-label="刷新网页"]')!.click());
    expect(document.querySelector("iframe")).not.toBe(frame);
    expect(document.querySelector(".canvas-link-web-mask")).not.toBeNull();
    play();
    act(() => document.querySelector<HTMLButtonElement>('.canvas-link-web-heading [aria-label="切回卡片"]')!.click());
    expect(document.querySelector("iframe")).toBeNull();
    act(() => document.querySelector<HTMLButtonElement>('[aria-label="预览网页"]')!.click());
    expect(document.querySelector(".canvas-link-web-mask")).not.toBeNull();
    expect(document.querySelector(".canvas-link-web-frame")!.hasAttribute("inert")).toBe(true);
  });

  it("取消选中和切换网址后退出网页操作", () => {
    const node = { ...base, type: "linkNode", data: { url: "https://selection-preview.example/", viewMode: "preview" } };
    render(node);
    const update = (next: Node) => act(() => root!.render(createElement(ReactFlow, {
      nodes: [next], edges: [], nodeTypes: { noteNode: TextNode, linkNode: LinkNode },
    })));
    act(() => document.querySelector<HTMLButtonElement>('[aria-label="开始操作网页"]')!.click());
    expect(document.querySelector(".canvas-link-web-mask")).toBeNull();
    update({ ...node, selected: false });
    expect(document.querySelector(".canvas-link-web-mask")).not.toBeNull();
    update(node);
    act(() => document.querySelector<HTMLButtonElement>('[aria-label="开始操作网页"]')!.click());
    update({ ...node, data: { ...node.data, url: "https://changed-preview.example/" } });
    expect(document.querySelector(".canvas-link-web-mask")).not.toBeNull();
    expect(document.querySelector("iframe")!.src).toBe("https://changed-preview.example/");
  });

  it("主动进入网页预览，使用隔离沙盒，并可恢复卡片宽度和预览尺寸", () => {
    const changed = vi.fn();
    controlled(
      {
        url: "https://preview-mode.example/docs",
        viewMode: "card",
        title: "参考",
        displayWidth: 420,
        displayHeight: 216,
      },
      changed,
    );
    expect(document.querySelector("iframe")).toBeNull();
    act(() =>
      document
        .querySelector<HTMLButtonElement>('[aria-label="预览网页"]')!
        .click(),
    );
    const frame = document.querySelector("iframe")!;
    expect(frame.src).toBe("https://preview-mode.example/docs");
    expect(frame.getAttribute("sandbox")).toBe("allow-scripts allow-forms");
    expect(frame.getAttribute("sandbox")).not.toContain("allow-same-origin");
    expect(frame.getAttribute("referrerpolicy")).toBe("no-referrer");
    expect(changed).toHaveBeenCalledWith(
      "n",
      expect.objectContaining({
        viewMode: "preview",
        cardWidth: 420,
        displayWidth: 800,
        displayHeight: 560,
      }),
    );
    expect(
      document.querySelector<HTMLElement>("[data-link-node]")!.style.height,
    ).toBe("560px");
    act(() =>
      document
        .querySelector<HTMLButtonElement>(
          '.canvas-link-web-heading [aria-label="切回卡片"]',
        )!
        .click(),
    );
    expect(document.querySelector("iframe")).toBeNull();
    expect(changed).toHaveBeenLastCalledWith(
      "n",
      expect.objectContaining({
        viewMode: "card",
        previewWidth: 800,
        previewHeight: 560,
        displayWidth: 420,
      }),
    );
    act(() =>
      document
        .querySelector<HTMLButtonElement>('[aria-label="预览网页"]')!
        .click(),
    );
    expect(document.querySelector("iframe")).not.toBeNull();
    act(() =>
      document
        .querySelector<HTMLButtonElement>('[aria-label="编辑链接"]')!
        .click(),
    );
    expect(document.querySelector("iframe")).toBeNull();
    expect(document.querySelector('[aria-label="链接网址"]')).not.toBeNull();
    expect(
      document.querySelector<HTMLElement>("[data-link-node]")!.style.width,
    ).toBe("420px");
  });

  it("重载已保存的预览尺寸，刷新会重建网页，异常时保留外部打开入口", () => {
    vi.useFakeTimers();
    controlled({
      url: "https://saved-preview.example/",
      viewMode: "preview",
      displayWidth: 980,
      displayHeight: 720,
      cardWidth: 380,
    });
    const frame = document.querySelector("iframe")!;
    expect(
      document.querySelector<HTMLElement>("[data-link-node]")!.style.width,
    ).toBe("980px");
    act(() =>
      document
        .querySelector<HTMLButtonElement>('[aria-label="刷新网页"]')!
        .click(),
    );
    expect(document.querySelector("iframe")).not.toBe(frame);
    act(() => vi.advanceTimersByTime(12000));
    expect(document.body.textContent).toContain("网页暂未响应");
    const external = document.querySelector<HTMLAnchorElement>(
      ".canvas-link-web-footer a",
    )!;
    expect(external.href).toBe("https://saved-preview.example/");
    expect(external.rel).toContain("noopener");
  });

  it("预检查未完成时也立即加载，播放和暂停只切换操作权限", async () => {
    let resolveCheck!: (value: { status: string }) => void;
    const checkSitePreview = vi.fn(() => new Promise<{ status: string }>(resolve => { resolveCheck = resolve; }));
    vi.stubGlobal("imageWorkbench", { checkSitePreview, getSiteIcon: async () => ({ origin: "https://eager-preview.example", dataUrl: null }) });
    await act(async () => controlled({ url: "https://eager-preview.example/" }));
    const frame = document.querySelector("iframe")!;
    expect(frame).not.toBeNull();
    expect(frame.src).toBe("https://eager-preview.example/");
    expect(frame.getAttribute("loading")).toBe("eager");
    expect(frame.style.pointerEvents).toBe("none");
    // 页面加载事件尚未到达，播放也不能重新创建或更换网址。
    act(() => document.querySelector<HTMLButtonElement>('[aria-label="开始操作网页"]')!.click());
    expect(document.querySelector("iframe")).toBe(frame);
    expect(frame.style.pointerEvents).toBe("");
    await act(async () => resolveCheck({ status: "available" }));
    expect(document.querySelector("iframe")).toBe(frame);
    expect(checkSitePreview).toHaveBeenCalledOnce();
    act(() => {
      frame.dispatchEvent(new Event("load"));
      document.querySelector<HTMLButtonElement>('[aria-label="退出网页操作"]')!.click();
    });
    expect(document.querySelector("iframe")).toBe(frame);
    expect(frame.style.pointerEvents).toBe("none");
    expect(document.querySelector(".canvas-link-web-status")).toBeNull();
  });

  it("证书或嵌入策略失败显示原因，重试恢复自动加载iframe", async () => {
    const checkSitePreview = vi.fn().mockResolvedValueOnce({ status: "unavailable", reason: "tls" }).mockResolvedValueOnce({ status: "available" });
    vi.stubGlobal("imageWorkbench", { checkSitePreview, getSiteIcon: async () => ({ origin: "https://certificate.example", dataUrl: null }) });
    await act(async () => {
      controlled({ url: "https://certificate.example/", viewMode: "preview" });
    });
    expect(document.querySelector("iframe")).toBeNull();
    expect(document.body.textContent).toContain("网站证书验证失败");
    expect(document.querySelector<HTMLAnchorElement>(".canvas-link-web-footer a")?.href).toBe("https://certificate.example/");
    await act(async () => document.querySelector<HTMLButtonElement>(".canvas-link-web-error button")!.click());
    expect(checkSitePreview).toHaveBeenCalledTimes(2);
    expect(document.querySelector("iframe")).not.toBeNull();
    expect(document.body.textContent).not.toContain("网站证书验证失败");
  });

  it("自动读取缓存图标，地址切换后忽略旧请求，坏图片回退默认图标", async () => {
    let resolveOld!: (value: { origin: string; dataUrl: string }) => void;
    const getSiteIcon = vi.fn((url: string) =>
      url.includes("old-icon")
        ? new Promise<{ origin: string; dataUrl: string }>((resolve) => {
            resolveOld = resolve;
          })
        : Promise.resolve({
            origin: url,
            dataUrl: "data:image/png;base64,bmV3",
          }),
    );
    vi.stubGlobal("imageWorkbench", { getSiteIcon });
    controlled({ url: "https://old-icon.example/" });
    await act(async () => {
      await Promise.resolve();
    });
    act(() =>
      document
        .querySelector<HTMLButtonElement>('[aria-label="编辑链接"]')!
        .click(),
    );
    await act(async () => {
      input("链接网址", "https://new-icon.example/");
      window.dispatchEvent(new Event(CANVAS_EDITOR_FLUSH_EVENT));
    });
    await act(async () => {
      await Promise.resolve();
    });
    act(() =>
      document.querySelector<HTMLButtonElement>(".canvas-link-done")!.click(),
    );
    expect(
      document.querySelector<HTMLImageElement>(".canvas-link-symbol img")!.src,
    ).toBe("data:image/png;base64,bmV3");
    await act(async () =>
      resolveOld({
        origin: "https://old-icon.example",
        dataUrl: "data:image/png;base64,b2xk",
      }),
    );
    expect(
      document.querySelector<HTMLImageElement>(".canvas-link-symbol img")!.src,
    ).toBe("data:image/png;base64,bmV3");
    act(() =>
      document
        .querySelector(".canvas-link-symbol img")!
        .dispatchEvent(new Event("error")),
    );
    expect(document.querySelector(".canvas-link-symbol img")).toBeNull();
    expect(document.querySelector(".canvas-link-symbol svg")).not.toBeNull();
    expect(getSiteIcon.mock.calls.map(([url]) => url)).toEqual([
      "https://old-icon.example",
      "https://new-icon.example",
    ]);
  });
});
