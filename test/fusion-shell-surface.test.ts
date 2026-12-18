// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { animateFusionShell } from "../src/components/workbench/fusion-shell-motion";

describe("胶囊表面与内容的交接", () => {
  it("形变表面避开箭头留白，箭头和标题随内容退场", () => {
    const dock = document.createElement("div");
    dock.innerHTML = '<div class="prompt-fusion-composer"></div><div class="prompt-fusion-capsule"></div><div class="prompt-fusion-collapsed"></div><button class="prompt-fusion-expand-handle"></button>';
    const records: Array<{ element: HTMLElement; frames: Keyframe[]; options: KeyframeAnimationOptions }> = [];
    for (const element of [dock, ...dock.querySelectorAll<HTMLElement>("*")]) {
      element.animate = vi.fn((frames, options) => {
        records.push({ element, frames: frames as Keyframe[], options: options as KeyframeAnimationOptions });
        return { cancel: vi.fn() } as unknown as Animation;
      });
    }
    const transition = animateFusionShell(dock, {
      from: new DOMRect(0, 0, 560, 150), to: new DOMRect(210, 114, 140, 36),
      side: null, capsule: true, capsuleChanged: true, fromRadius: "16px", toRadius: "999px", contentPadding: "4px 0 0"
    });
    const surface = records.find(record => record.options.pseudoElement === "::after");
    expect(surface?.frames[0].inset).toBe("var(--fusion-header-space, 24px) 0px 0px");
    expect(surface?.frames.at(-1)?.inset).toBe("0px 0px 0px");
    for (const name of ["collapsed", "expand-handle", "composer"]) {
      const record = records.find(record => record.element.classList.contains(`prompt-fusion-${name}`));
      expect(record?.frames[0].opacity).toBe(1);
      expect(record?.frames.find(frame => frame.offset === .24)?.opacity).toBe(0);
    }
    const capsule = records.find(record => record.element.classList.contains("prompt-fusion-capsule"));
    expect(capsule?.frames.find(frame => frame.offset === .48)?.opacity).toBe(0);
    expect(capsule?.frames.at(-1)?.opacity).toBe(1);
    const shell = records.find(record => record.element === dock && !record.options.pseudoElement);
    expect(shell?.frames.at(-1)?.borderRadius).toBe("18px");
    transition.cancel();
    expect(dock.hasAttribute("data-fusion-sizing")).toBe(false);
  });
});
