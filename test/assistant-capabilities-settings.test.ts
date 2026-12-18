// @vitest-environment jsdom
import { act, createElement, type ComponentProps } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { PiAgentSettingsPanel } from "../src/components/workbench/settings/PiAgentSettingsPanel";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
function props(): ComponentProps<typeof PiAgentSettingsPanel> {
  return { available: false, enabled: false, model: "chat-model", inventory: {
    builtinTools: [{ name: "read", description: "读取文件", risk: "read" }], iterlayTools: [], skills: [], extensions: [], warnings: [] },
    resourceError: null, assistantSkills: [], builtinTools: ["read"], iterlayTools: [], skillPaths: [], extensionPaths: [],
    customSkillPaths: [], customExtensionPaths: [], webSearchMaxResults: 5,
    onEnabledChange: vi.fn(), onConfigureModel: vi.fn(), onBuiltinToolsChange: vi.fn(), onIterlayToolsChange: vi.fn(),
    onSkillPathsChange: vi.fn(), onExtensionPathsChange: vi.fn(), onCustomSkillPathsChange: vi.fn(),
    onCustomExtensionPathsChange: vi.fn(), onWebSearchMaxResultsChange: vi.fn(),
    onRefresh: vi.fn(), onEditAssistantSkill: vi.fn() };
}

describe("understandable assistant capabilities", () => {
  it("labels the switch, explains model readiness, and preserves a saved preference while unavailable", async () => {
    const container = document.createElement("div"); const root = createRoot(container);
    const input = { ...props(), enabled: true };
    try {
      await act(async () => root.render(createElement(PiAgentSettingsPanel, input)));
      const toggle = container.querySelector<HTMLButtonElement>('.pi-agent-mode [role="switch"]')!;
      expect(toggle.disabled).toBe(false);
      expect(toggle.getAttribute("aria-checked")).toBe("true");
      expect(container.querySelector(`label[for="${toggle.id}"]`)?.textContent).toBe("允许助手执行操作");
      expect(container.querySelector(".settings-page-header [role='switch']")).toBeNull();
      expect(container.textContent).toContain("仅使用已允许的操作");
      expect(container.querySelector(".pi-overview-summary")?.textContent).toContain("等待配置模型");
      const configure = [...container.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent === "配置对话模型")!;
      await act(async () => configure.click());
      expect(input.onConfigureModel).toHaveBeenCalledOnce();
      await act(async () => toggle.click());
      expect(input.onEnabledChange).toHaveBeenCalledWith(false);
    } finally { await act(async () => root.unmount()); }
  });

  it("allows inspecting actions without a configured model and keeps grants separate from the execution switch", async () => {
    const container = document.createElement("div"); const root = createRoot(container);
    const input = props();
    try {
      await act(async () => root.render(createElement(PiAgentSettingsPanel, input)));
      const tab = [...container.querySelectorAll<HTMLButtonElement>(".pi-resource-tabs button")].find((button) => button.textContent === "操作与权限")!;
      await act(async () => tab.click());
      expect(container.querySelector(".pi-resource-list")?.textContent).toContain("读取文件");
      expect(container.querySelector(".pi-resource-intro")?.textContent).toContain("关闭的操作不会被调用");
      expect(input.onEnabledChange).not.toHaveBeenCalled();
    } finally { await act(async () => root.unmount()); }
  });

  it("can enable actions when ready and shows a recovery message instead of an endless loading state", async () => {
    const container = document.createElement("div"); const root = createRoot(container);
    const input = { ...props(), available: true, inventory: null, resourceError: "读取失败" };
    try {
      await act(async () => root.render(createElement(PiAgentSettingsPanel, input)));
      await act(async () => container.querySelector<HTMLButtonElement>('.pi-agent-mode [role="switch"]')!.click());
      expect(input.onEnabledChange).toHaveBeenCalledWith(true);
      expect(container.querySelector('select[aria-label="单次任务步数"]')).toBeNull();
      const references = container.querySelector<HTMLSelectElement>('select[aria-label="搜索参考数量"]')!;
      await act(async () => { references.value = "10"; references.dispatchEvent(new Event("change", { bubbles: true })); });
      expect(input.onWebSearchMaxResultsChange).toHaveBeenCalledWith(10);
      const tab = [...container.querySelectorAll<HTMLButtonElement>(".pi-resource-tabs button")].find((button) => button.textContent === "操作与权限")!;
      await act(async () => tab.click());
      expect(container.querySelector(".pi-resource-list")?.textContent).toContain("请点击上方刷新重试");
      expect(container.querySelector(".pi-resource-list")?.textContent).not.toContain("正在读取");
    } finally { await act(async () => root.unmount()); }
  });
});


describe("assistant capability navigation", () => {
  it("keeps task controls visible and places reference text in a closed disclosure", async () => {
    const container = document.createElement("div"); const root = createRoot(container);
    try {
      await act(async () => root.render(createElement(PiAgentSettingsPanel, { ...props(), available: true })));
      expect([...container.querySelectorAll(".pi-resource-tabs button")].map((button) => button.textContent))
        .toEqual(["常规设置", "操作与权限", "指南与扩展", "执行记录"]);
      expect(container.querySelector(".pi-resource-subtabs")).toBeNull();
      expect(container.textContent).not.toContain("单次任务步数");
      expect(container.querySelector('select[aria-label="搜索参考数量"]')?.closest("details")).toBeNull();
      const help = container.querySelector<HTMLDetailsElement>(".pi-overview-help")!;
      expect(help.open).toBe(false);
      expect(help.textContent).toContain("生成、覆盖、删除和导出会先向你确认");
      expect(container.querySelector('[role="status"]')).toBeNull();
    } finally { await act(async () => root.unmount()); }
  });

  it("keeps guides, custom paths and extensions reachable without changing permissions", async () => {
    const container = document.createElement("div"); const root = createRoot(container);
    const input = props();
    async function click(label: string, selector = ".pi-resource-tabs button"): Promise<void> {
      const button = [...container.querySelectorAll<HTMLButtonElement>(selector)].find((item) => item.textContent?.startsWith(label))!;
      await act(async () => button.click());
    }
    try {
      await act(async () => root.render(createElement(PiAgentSettingsPanel, input)));
      await click("指南与扩展");
      expect(container.querySelector('.pi-resource-subtabs [aria-pressed="true"]')?.textContent).toBe("创作指南0");
      await click("自定义指南", ".pi-resource-subtabs button");
      const path = container.querySelector<HTMLInputElement>('input[placeholder="添加 Skill 文件或目录"]')!;
      expect(path).not.toBeNull();
      await act(async () => {
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
        setter.call(path, "/tmp/my-guide");
        path.dispatchEvent(new Event("input", { bubbles: true }));
      });
      await act(async () => [...container.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent === "添加")!.click());
      expect(input.onCustomSkillPathsChange).toHaveBeenCalledWith(["/tmp/my-guide"]);
      expect(input.onSkillPathsChange).toHaveBeenCalledWith(["/tmp/my-guide"]);
      await click("高级扩展", ".pi-resource-subtabs button");
      expect(container.querySelector('input[placeholder="添加扩展文件或目录"]')).not.toBeNull();
      await click("操作与权限");
      expect(container.querySelector('.pi-resource-subtabs [aria-pressed="true"]')?.textContent).toBe("可执行操作1");
      expect(container.querySelector(".pi-resource-list")?.textContent).toContain("读取文件");
      expect(input.onEnabledChange).not.toHaveBeenCalled();
      expect(input.onBuiltinToolsChange).not.toHaveBeenCalled();
    } finally { await act(async () => root.unmount()); }
  });

  it("opens the screen permission entry in the correct navigation group", async () => {
    const container = document.createElement("div"); const root = createRoot(container);
    try {
      await act(async () => root.render(createElement(PiAgentSettingsPanel, { ...props(), initialTab: "permissions" })));
      expect(container.querySelector('.pi-resource-tabs [aria-pressed="true"]')?.textContent).toBe("操作与权限");
      expect(container.querySelector('.pi-resource-subtabs [aria-pressed="true"]')?.textContent).toBe("屏幕访问");
      expect(container.querySelector('[aria-label="助手权限设置"]')).not.toBeNull();
    } finally { await act(async () => root.unmount()); }
  });
});
