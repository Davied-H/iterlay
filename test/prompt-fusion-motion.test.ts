// @vitest-environment jsdom
import { act, createElement, useState } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { FUSION_SHELL_EASING } from "../src/components/workbench/fusion-shell-motion";
import { PromptFusionDock } from "../src/components/workbench/PromptFusionDock";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

async function fixture(reduced = false, autoCollapseToCapsule = false) {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const originalAnimate = HTMLElement.prototype.animate;
  const originalMedia = Object.getOwnPropertyDescriptor(window, "matchMedia");
  Object.defineProperty(window, "matchMedia", { configurable: true, value: () => ({ matches: reduced }) });
  let visibleHeight: number | undefined;
  let visibleWidth: number | undefined;
  let changeDockSide!: (side: "right" | null) => void;
  const records: Array<{ target: HTMLElement; frames: Keyframe[]; options: number | KeyframeAnimationOptions | undefined; animation: { playState: string; onfinish: (() => void) | null; cancel: ReturnType<typeof vi.fn> } }> = [];
  HTMLElement.prototype.animate = function (frames, options) {
    const animation = { playState: "running", onfinish: null as (() => void) | null, cancel: vi.fn(() => {
      animation.playState = "idle";
      if (this.classList.contains("prompt-fusion")) { visibleHeight = undefined; visibleWidth = undefined; }
    }) };
    records.push({ target: this, frames: frames as Keyframe[], options, animation });
    return animation as unknown as Animation;
  };
  const bounds = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    if (this.classList.contains("prompt-fusion") && this.dataset.fusionCapsule === "true") {
      const height = visibleHeight ?? 36;
      const width = visibleWidth ?? 140;
      return new DOMRect(380 - width / 2, 900 - height, width, height);
    }
    if (this.classList.contains("prompt-fusion") && this.dataset.assistantDockSide === "right") {
      return new DOMRect(640, 48, 360, 852);
    }
    const height = this.classList.contains("prompt-fusion")
      ? visibleHeight ?? (this.dataset.fusionExpanded === "true" ? 560 : 150)
      : this.classList.contains("prompt-fusion-conversation") ? 410 : 150;
    return new DOMRect(100, 900 - height, this.classList.contains("prompt-fusion") ? visibleWidth ?? 560 : 560, height);
  });
  function Harness() {
    const [open, setOpen] = useState(false);
    const [dockSide, setDockSide] = useState<"right" | null>(null);
    changeDockSide = setDockSide;
    return createElement(PromptFusionDock, {
      open, dockSide, autoCollapseToCapsule, onOpenChange: setOpen, busy: false, inputDisabled: false,
      assistant: createElement("p", null, "保留会话"), value: "AI 草稿", directValue: "普通草稿", contextImages: [],
      controls: null, directEditor: null, directAction: null,
      onValueChange: vi.fn(), onDirectValueChange: vi.fn(), onPromptContextChange: vi.fn(), onSubmit: vi.fn(),
      onStop: vi.fn(), onPasteImages: vi.fn(), onPasteCanvasReferences: vi.fn()
    });
  }
  await act(async () => root.render(createElement(Harness)));
  return {
    container, records, toggle: async () => { await act(async () => container.querySelector<HTMLButtonElement>(".prompt-fusion-expand-handle")!.click()); },
    sample: (height: number, width?: number) => { visibleHeight = height; visibleWidth = width; },
    dock: async (side: "right" | null) => { await act(async () => changeDockSide(side)); },
    cleanup: async () => {
      await act(async () => root.unmount());
      container.remove(); bounds.mockRestore(); HTMLElement.prototype.animate = originalAnimate;
      if (originalMedia) Object.defineProperty(window, "matchMedia", originalMedia);
      else Reflect.deleteProperty(window, "matchMedia");
    }
  };
}

describe("assistant dock motion", () => {
  it("胶囊收起期间保留退出会话，动画结束后再隐藏", async () => {
    const f = await fixture(false, true);
    try {
      await f.toggle();
      const conversation = f.container.querySelector<HTMLElement>(".prompt-fusion-conversation")!;
      expect(conversation.hidden).toBe(false);
      await act(async () => {
        document.body.dispatchEvent(new Event("pointerdown", { bubbles: true }));
        await new Promise(resolve => setTimeout(resolve, 220));
      });
      const closing = f.records.filter(record => record.target.classList.contains("prompt-fusion")).at(-1)!;
      expect(closing.frames).toMatchObject([{ width: "560px", height: "560px" }, { width: "140px", height: "36px" }]);
      expect(conversation.hidden).toBe(false);
      expect(conversation.hasAttribute("inert")).toBe(true);
      closing.animation.playState = "finished";
      await act(async () => closing.animation.onfinish?.());
      expect(conversation.hidden).toBe(true);
    } finally { await f.cleanup(); }
  });

  it("收起中途重新展开从当前可见尺寸继续，过期回调不干扰新动画", async () => {
    const f = await fixture(false, true);
    try {
      await act(async () => {
        document.body.dispatchEvent(new Event("pointerdown", { bubbles: true }));
        await new Promise(resolve => setTimeout(resolve, 220));
      });
      const closing = f.records.filter(record => record.target.classList.contains("prompt-fusion")).at(-1)!;
      f.sample(100, 420);
      await act(async () => f.container.querySelector<HTMLButtonElement>(".prompt-fusion-capsule-open")!.click());
      const opening = f.records.filter(record => record.target.classList.contains("prompt-fusion")).at(-1)!;
      expect(opening.frames[0]).toMatchObject({ width: "420px", height: "100px" });
      await act(async () => closing.animation.onfinish?.());
      expect(f.container.querySelector(".prompt-fusion")?.hasAttribute("data-fusion-sizing")).toBe(true);
      opening.animation.playState = "finished";
      await act(async () => opening.animation.onfinish?.());
      expect(f.container.querySelector(".prompt-fusion")?.hasAttribute("data-fusion-sizing")).toBe(false);
    } finally { await f.cleanup(); }
  });

  it("uses a single shell size transition for the capsule and keeps the editor mounted", async () => {
    const f = await fixture(false, true);
    try {
      const input = f.container.querySelector("textarea");
      const composer = f.container.querySelector<HTMLElement>(".prompt-fusion-composer")!;
      await act(async () => {
        document.body.dispatchEvent(new Event("pointerdown", { bubbles: true }));
        await new Promise(resolve => setTimeout(resolve, 220));
      });
      const closing = f.records.filter(record => record.target.classList.contains("prompt-fusion")).at(-1)!;
      expect(closing.frames).toMatchObject([{ width: "560px", height: "150px" }, { width: "140px", height: "36px" }]);
      expect(closing.options).toMatchObject({ duration: 340, easing: FUSION_SHELL_EASING });
      expect(composer.style.position).toBe("");
      expect(composer.style.width).toBe("");
      const shell = f.container.querySelector<HTMLElement>(".prompt-fusion")!;
      expect(shell.style.getPropertyValue("--fusion-content-width")).toBe("560px");
      const contents = f.records.filter(record => record.target === composer);
      expect(contents.at(-1)?.frames.at(-1)).toMatchObject({ opacity: 0, offset: 1 });
      closing.animation.playState = "finished";
      await act(async () => closing.animation.onfinish?.());
      await act(async () => f.container.querySelector<HTMLButtonElement>(".prompt-fusion-capsule-open")!.click());
      const opening = f.records.filter(record => record.target.classList.contains("prompt-fusion")).at(-1)!;
      expect(closing.animation.cancel).toHaveBeenCalled();
      expect(opening.frames).toMatchObject([{ width: "140px", height: "36px" }, { width: "560px", height: "150px" }]);
      expect(opening.options).toMatchObject({ duration: 300 });
      expect(f.container.querySelector(".prompt-fusion")?.hasAttribute("data-fusion-sizing")).toBe(true);
      opening.animation.playState = "finished";
      await act(async () => opening.animation.onfinish?.());
      expect(f.container.querySelector(".prompt-fusion")?.hasAttribute("data-fusion-sizing")).toBe(false);
      expect(shell.style.getPropertyValue("--fusion-content-width")).toBe("");
      expect(f.container.querySelector("textarea")).toBe(input);
      expect(input?.value).toBe("AI 草稿");
      expect(composer.style.position).toBe("");
      expect(composer.style.width).toBe("");
    } finally { await f.cleanup(); }
  });
  it("moves the sidebar into the bottom composer with continuous geometry and keeps the draft mounted", async () => {
    const f = await fixture();
    try {
      const input = f.container.querySelector("textarea");
      await f.dock("right");
      const docking = f.records.filter(record => record.target.classList.contains("prompt-fusion")).at(-1)!;
      docking.animation.playState = "finished";
      await act(async () => docking.animation.onfinish?.());
      await f.dock(null);
      expect(docking.animation.cancel).toHaveBeenCalled();
      const floating = f.records.filter(record => record.target.classList.contains("prompt-fusion")).at(-1)!;
      expect(floating.frames).toEqual([
        { translate: "440px 0px", width: "360px", height: "852px" },
        { translate: "0px 0px", width: "560px", height: "150px" }
      ]);
      expect(f.container.querySelector("textarea")).toBe(input);
      expect(input?.value).toBe("AI 草稿");
      expect(f.container.querySelector('[data-assistant-dock-side="floating"]')).not.toBeNull();
    } finally { await f.cleanup(); }
  });
  it("reverses from the visible height and hides the exiting conversation only when collapse finishes", async () => {
    const f = await fixture();
    try {
      await f.toggle();
      const opening = f.records.find(({ target }) => target.classList.contains("prompt-fusion"))!;
      expect(opening.frames).toEqual([{ height: "150px" }, { height: "560px" }]);
      f.sample(315);
      await f.toggle();
      const closing = f.records.filter(({ target }) => target.classList.contains("prompt-fusion")).at(-1)!;
      expect(opening.animation.cancel).toHaveBeenCalled();
      expect(closing.frames).toEqual([{ height: "315px" }, { height: "150px" }]);
      const conversation = f.container.querySelector<HTMLElement>(".prompt-fusion-conversation")!;
      expect(conversation.hidden).toBe(false);
      expect(conversation.getAttribute("aria-hidden")).toBe("true");
      expect(conversation.hasAttribute("inert")).toBe(true);
      await act(async () => opening.animation.onfinish?.());
      expect(conversation.hidden).toBe(false);
      closing.animation.playState = "finished";
      await act(async () => closing.animation.onfinish?.());
      expect(conversation.hidden).toBe(true);
      expect(f.container.querySelector(".prompt-fusion")?.hasAttribute("data-fusion-transition")).toBe(false);
      expect(f.container.querySelector<HTMLTextAreaElement>("textarea")?.value).toBe("AI 草稿");
    } finally { await f.cleanup(); }
  });

  it("switches immediately and leaves no exiting content when reduced motion is enabled", async () => {
    const f = await fixture(true);
    try {
      await f.toggle();
      expect(f.container.querySelector<HTMLElement>(".prompt-fusion-conversation")?.hidden).toBe(false);
      await f.toggle();
      expect(f.container.querySelector<HTMLElement>(".prompt-fusion-conversation")?.hidden).toBe(true);
      await f.dock("right");
      await f.dock(null);
      expect(f.records).toHaveLength(0);
    } finally { await f.cleanup(); }
  });

  it("减少动态效果模式直接切换胶囊，不留下退出会话或尺寸锁定", async () => {
    const f = await fixture(true, true);
    try {
      await f.toggle();
      await act(async () => {
        document.body.dispatchEvent(new Event("pointerdown", { bubbles: true }));
        await new Promise(resolve => setTimeout(resolve, 220));
      });
      expect(f.container.querySelector<HTMLElement>(".prompt-fusion-conversation")?.hidden).toBe(true);
      expect(f.container.querySelector(".prompt-fusion")?.hasAttribute("data-fusion-sizing")).toBe(false);
      expect(f.container.querySelector(".prompt-fusion")?.getAttribute("data-fusion-capsule")).toBe("true");
      await act(async () => f.container.querySelector<HTMLButtonElement>(".prompt-fusion-capsule-open")!.click());
      expect(f.container.querySelector(".prompt-fusion")?.hasAttribute("data-fusion-capsule")).toBe(false);
      expect(f.records).toHaveLength(0);
    } finally { await f.cleanup(); }
  });
});
