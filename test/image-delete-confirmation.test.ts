// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { ImageDeleteConfirmation } from "../src/components/workbench/ImageDeleteConfirmation";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it("删除确认展示数量和恢复说明，回车尊重当前焦点和忙碌状态", async () => {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const onConfirm = vi.fn(), onCancel = vi.fn();
  const render = (busy: boolean) => act(async () => root.render(createElement(ImageDeleteConfirmation, {
    count: 3, busy, onConfirm, onCancel
  })));
  try {
    await render(false);
    const dialog = document.querySelector<HTMLElement>("[data-confirmation]")!;
    expect(dialog.textContent).toContain("删除 3 张图片");
    expect(dialog.textContent).toContain("评论会保留");
    expect(document.activeElement).toBe(dialog);
    const enter = () => document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    enter();
    expect(onConfirm).toHaveBeenCalledOnce();
    const cancel = dialog.querySelector("button")!;
    cancel.focus();
    enter();
    expect(onConfirm).toHaveBeenCalledOnce();
    cancel.click();
    expect(onCancel).toHaveBeenCalledOnce();
    await render(true);
    dialog.focus();
    enter();
    expect(onConfirm).toHaveBeenCalledOnce();
    expect(dialog.querySelectorAll("button:disabled")).toHaveLength(2);
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});
