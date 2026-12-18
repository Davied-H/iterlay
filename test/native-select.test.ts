// @vitest-environment jsdom
import { act, createElement, createRef } from "react";
import { readFileSync } from "node:fs";
import path from "node:path";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NativeSelect } from "../src/components/ui/native-select";

const css = readFileSync(path.resolve("src/components/ui/native-select.css"), "utf8");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const disposers: Array<() => Promise<void>> = [];
afterEach(async () => { for (const dispose of disposers.splice(0)) await dispose(); });

async function mount(element: React.ReactElement) {
  const style = document.createElement("style"); style.textContent = css; document.head.append(style);
  const host = document.createElement("form"); document.body.append(host);
  const root = createRoot(host);
  await act(async () => root.render(element));
  disposers.push(async () => { await act(async () => root.unmount()); host.remove(); style.remove(); });
  return host;
}

describe("NativeSelect", () => {
  it("reserves independent space for its inset arrow and long selected text", async () => {
    const label = "程序员的一天 · 一个很长的项目画板名称，用于验证窄控件仍保留完整选项";
    const host = await mount(createElement(NativeSelect, { name: "board", "aria-label": "默认画板", defaultValue: "chosen" },
      createElement("option", { value: "chosen" }, label)));
    const select = host.querySelector("select")!;
    const indicator = host.querySelector<SVGElement>("[data-native-select-indicator]")!;
    const controlStyle = getComputedStyle(select), indicatorStyle = getComputedStyle(indicator);
    expect(controlStyle.appearance).toBe("none");
    expect(indicatorStyle.insetInlineEnd).toBe("12px");
    expect(parseFloat(controlStyle.paddingInlineEnd)).toBeGreaterThan(
      parseFloat(indicatorStyle.insetInlineEnd) + parseFloat(indicatorStyle.width)
    );
    expect(controlStyle.textOverflow).toBe("ellipsis");
    expect(controlStyle.maxWidth).toBe("100%");
    expect(indicatorStyle.pointerEvents).toBe("none");
    expect(select.selectedOptions[0].textContent).toBe(label);
    expect(new FormData(host).get("board")).toBe("chosen");
  });

  it("retains native focus, change events, label association and forwarded refs", async () => {
    const ref = createRef<HTMLSelectElement>(), change = vi.fn();
    const host = await mount(createElement("label", { htmlFor: "agent-choice" }, "编程助手",
      createElement(NativeSelect, { id: "agent-choice", name: "agent", ref, defaultValue: "codex", onChange: change },
        createElement("option", { value: "codex" }, "Codex"),
        createElement("option", { value: "claude-code" }, "Claude Code"))));
    const select = host.querySelector("select")!;
    expect(ref.current).toBe(select);
    expect(select.labels?.[0].textContent).toContain("编程助手");
    await act(async () => { select.focus(); select.value = "claude-code"; select.dispatchEvent(new Event("change", { bubbles: true })); });
    expect(document.activeElement).toBe(select);
    expect(change).toHaveBeenCalledOnce();
    expect(new FormData(host).get("agent")).toBe("claude-code");
    expect(host.querySelector('[data-native-select-indicator]')?.getAttribute("aria-hidden")).toBe("true");
  });

  it("preserves disabled controls as nonfocusable and outside submitted form values", async () => {
    const host = await mount(createElement(NativeSelect, { name: "board", disabled: true, defaultValue: "chosen" },
      createElement("option", { value: "chosen" }, "当前画板")));
    const select = host.querySelector("select")!;
    select.focus();
    expect(select.disabled).toBe(true);
    expect(document.activeElement).not.toBe(select);
    expect(new FormData(host).has("board")).toBe(false);
  });
});
