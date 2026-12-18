// @vitest-environment jsdom
import { act, createElement, useState } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { OverlayInteractionProvider } from "../src/components/ui/overlay-interaction";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "../src/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "../src/components/ui/popover";
import { CreationAssistantPage } from "../src/components/workbench/CreationAssistantPage";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("covered workspace interactions", () => {
  it.each(["menu", "popover"] as const)("closes a canvas %s when its workspace is covered and keeps it closed on return", async (kind) => {
    const container = document.createElement("div"); document.body.append(container);
    const root = createRoot(container);
    function Harness({ interactive }: { interactive: boolean }) {
      const [open, setOpen] = useState(true);
      return createElement(OverlayInteractionProvider, { value: interactive },
        kind === "menu" ? createElement(DropdownMenu, { open, onOpenChange: setOpen },
          createElement(DropdownMenuTrigger, null, "底层模型"),
          createElement(DropdownMenuContent, null, createElement(DropdownMenuItem, null, "画布视频模型")))
        : createElement(Popover, { open, onOpenChange: setOpen },
          createElement(PopoverTrigger, null, "底层参数"), createElement(PopoverContent, null, "画布生成参数")));
    }
    try {
      await act(async () => root.render(createElement(Harness, { interactive: true })));
      expect(document.querySelector(kind === "menu" ? '[role="menu"]' : '[role="dialog"]')).not.toBeNull();
      await act(async () => root.render(createElement(Harness, { interactive: false })));
      expect(document.querySelector(kind === "menu" ? '[role="menu"]' : '[role="dialog"]')).toBeNull();
      await act(async () => root.render(createElement(Harness, { interactive: true })));
      expect(document.querySelector(kind === "menu" ? '[role="menu"]' : '[role="dialog"]')).toBeNull();
    } finally { await act(async () => root.unmount()); container.remove(); }
  });

  it.each(["你好", "做一个视频"])("对话入口为文本模型，并把所选模型用于请求：%s", async instruction => {
    const container = document.createElement("div"); document.body.append(container);
    const root = createRoot(container);
    const interpret = vi.fn().mockResolvedValue({ message: "已收到", intent: "chat", fields: [] });
    try {
      await act(async () => root.render(createElement(CreationAssistantPage, {
        boards: [], imageProviders: [{ id: "image", name: "Image service", type: "openai-compatible", model: "image-model",
          apiMode: "images", baseUrl: "http://localhost", generationEndpoint: "/images/generations", supportsReferenceImages: true }],
        activeImageProviderId: "image", activeImageModel: "image-model",
        textProviders: [
          { id: "text-a", name: "Text service A", type: "openai-compatible", model: "text-model-a", baseUrl: "http://localhost" },
          { id: "text-b", name: "Text service B", type: "openai-compatible", model: "text-model-b", baseUrl: "http://localhost" }
        ], activeTextProviderId: "text-a",
        onInterpret: interpret, onCreate: vi.fn(), onOpenBoard: vi.fn(), onOpenSettings: vi.fn()
      })));
      const textarea = container.querySelector<HTMLTextAreaElement>("#create-chat-input")!;
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set?.call(textarea, instruction);
        textarea.dispatchEvent(new Event("input", { bubbles: true }));
      });
      const button = container.querySelector<HTMLButtonElement>('[aria-label="选择 Agent 和模型"]');
      expect(button).not.toBeNull();
      expect(button!.textContent).toContain("text-model-a");
      expect(button!.closest(".create-chat-composer-toolbar")).not.toBeNull();
      await act(async () => { button!.focus(); button!.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })); });
      const pi = [...document.querySelectorAll<HTMLElement>('[role="menuitem"][aria-haspopup="menu"]')].find(item => item.textContent?.includes("Pi Agent"))!;
      await act(async () => pi.click());
      const options = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')];
      const option = options.find(item => item.textContent?.includes("text-model-b"));
      expect(option).toBeDefined();
      expect(options.some(item => item.textContent?.includes("image-model"))).toBe(false);
      await act(async () => option!.click());
      expect(button!.textContent).toContain("text-model-b");
      await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="发送给 Pi Agent"]')!.click());
      expect(interpret).toHaveBeenCalledOnce();
      expect(interpret.mock.calls[0][0]).toMatchObject({ textProviderId: "text-b" });
      expect(interpret.mock.calls[0][0].currentFields).toContainEqual({ label: "图片模型", value: "image-model" });
    } finally { await act(async () => root.unmount()); container.remove(); window.localStorage.removeItem("iterlay:creation:active"); }
  });

});
