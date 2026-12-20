// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CodingAgentSettings } from "../src/components/workbench/settings/CodingAgentSettings";
import type { CodingAgentIntegrationStatus } from "../shared/agent-integration";
import { loadUiTextCatalog } from "../src/i18n/ui-text";

const mock = vi.hoisted(() => ({ getCodingAgentStatus: vi.fn(), installAgentSkill: vi.fn(), installCli: vi.fn(), removeAgentSkill: vi.fn(), getSettings: vi.fn(), listBoards: vi.fn(), updateSettings: vi.fn() }));
vi.mock("../src/lib/image-workbench-api", () => ({ getImageWorkbenchApi: () => mock, getWorkbenchErrorMessage: (error: Error) => error.message }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const state: CodingAgentIntegrationStatus = { development: true, cli: { installed: true, pathConfigured: true, path: "/test/bin/iterlay" }, clients: [{ id: "codex", detected: true, detection: "installed", skillInstalled: false, skillManaged: false, skillPath: "/test/skills/iterlay-cli", legacyConfigured: true }] };
const configured = (): CodingAgentIntegrationStatus => ({ ...state, clients: [{ ...state.clients[0], skillInstalled: true, skillManaged: true, legacyConfigured: false }] });
afterEach(() => { vi.resetAllMocks(); vi.restoreAllMocks(); document.documentElement.lang = "zh-CN"; });

async function render(options: { providerReady?: boolean; state?: CodingAgentIntegrationStatus } = {}) {
  const container = document.createElement("div"); document.body.append(container);
  const root = createRoot(container), onOpenModels = vi.fn(), onImportBoard = vi.fn(), onOpenBoards = vi.fn();
  mock.getSettings.mockResolvedValue({ cliDefaultBoardId: "" });
  mock.listBoards.mockResolvedValue([{ id: "chosen", name: "我的创作" }]);
  mock.updateSettings.mockResolvedValue({ ok: true });
  mock.getCodingAgentStatus.mockResolvedValue(structuredClone(options.state ?? state));
  await act(async () => root.render(createElement(CodingAgentSettings, { disabled: false, providerReady: options.providerReady ?? true, onOpenModels, onImportBoard, onOpenBoards })));
  const button = (label: string) => {
    const element = [...container.querySelectorAll<HTMLButtonElement>("button")].find(item => item.getAttribute("aria-label") === label || item.textContent?.trim() === label);
    expect(element, label).toBeDefined(); return element!;
  };
  const click = async (label: string) => { await act(async () => button(label).click()); };
  const select = async (label: string, value: string) => {
    const element = container.querySelector<HTMLSelectElement>(`select[aria-label="${label}"]`)!;
    expect(element, label).not.toBeNull();
    await act(async () => { element.value = value; element.dispatchEvent(new Event("change", { bubbles: true })); });
    return element;
  };
  const open = async (label: string) => {
    const details = [...container.querySelectorAll<HTMLDetailsElement>("details")].find(item => item.querySelector("summary")?.textContent === label)!;
    expect(details, label).toBeDefined();
    await act(async () => details.open = true);
    return details;
  };
  const dispose = async () => { await act(async () => root.unmount()); container.remove(); };
  return { container, button, click, select, open, onOpenModels, onImportBoard, onOpenBoards, dispose };
}

describe("Coding Agent settings", () => {
  it("shows configuration directly and keeps tutorials and maintenance closed", async () => {
    const f = await render();
    try {
      expect([...f.container.querySelectorAll(".coding-agent-body > .settings-group > h3")].map(item => item.textContent)).toEqual(["常用设置", "编程工具", "运行环境"]);
      expect(f.container.querySelector('select[aria-label="默认编程工具"]')).not.toBeNull();
      expect(f.container.querySelector('select[aria-label="CLI 默认画板"]')).not.toBeNull();
      expect(f.button("配置 Codex").closest("details")).toBeNull();
      expect(f.container.querySelector(".coding-agent-steps")).toBeNull();
      const disclosures = [...f.container.querySelectorAll<HTMLDetailsElement>(".coding-agent-body > details")];
      expect(disclosures.map(item => item.querySelector("summary")?.textContent)).toEqual(["使用方法与示例", "高级维护"]);
      expect(disclosures.every(item => !item.open)).toBe(true);
    } finally { await f.dispose(); }
  });

  it("uses shared inset indicators for both common selectors", async () => {
    const f = await render();
    try {
      for (const label of ["默认编程工具", "CLI 默认画板"]) {
        const select = f.container.querySelector<HTMLSelectElement>(`select[aria-label="${label}"]`)!;
        expect(select.options.length).toBeGreaterThan(1);
        expect(select.closest("[data-native-select]")?.querySelector('[data-native-select-indicator][aria-hidden="true"]')).not.toBeNull();
      }
    } finally { await f.dispose(); }
  });

  it("persists the default tool and retains it on save failure", async () => {
    const f = await render();
    try {
      const select = await f.select("默认编程工具", "claude-code");
      expect(mock.updateSettings).toHaveBeenCalledWith({ defaultCodingAgent: "claude-code" });
      expect(select.value).toBe("claude-code");
      mock.updateSettings.mockRejectedValue(new Error("磁盘不可写"));
      await f.select("默认编程工具", "codex");
      expect(select.value).toBe("claude-code");
      expect(select.closest(".settings-row")?.querySelector('[role="alert"]')?.textContent).toContain("磁盘不可写");
    } finally { await f.dispose(); }
  });

  it("updates a legacy configuration inline without navigating away", async () => {
    const f = await render(); mock.installAgentSkill.mockResolvedValue(configured());
    try {
      await f.click("配置 Codex");
      expect(mock.installAgentSkill).toHaveBeenCalledWith("codex");
      const row = f.container.querySelector('[data-agent="codex"]')!;
      expect(row.querySelector(".coding-agent-state")?.textContent).toBe("已配置");
      expect(row.querySelector('[role="status"]')?.textContent).toContain("新开会话");
      expect(f.button("复制 Codex 使用命令")).toBeDefined();
      expect([...f.container.querySelectorAll<HTMLDetailsElement>(".coding-agent-details")].every(item => !item.open)).toBe(true);
    } finally { await f.dispose(); }
  });

  it("keeps a failed setup actionable with its error next to the tool", async () => {
    const f = await render(); mock.installAgentSkill.mockRejectedValue(new Error("配置文件不可写"));
    try {
      await f.click("配置 Codex");
      expect(f.container.querySelector('[data-agent="codex"] [role="alert"]')?.textContent).toContain("配置文件不可写");
      expect(f.button("配置 Codex").disabled).toBe(false);
    } finally { await f.dispose(); }
  });

  it("allows tool setup before the CLI or image model is configured", async () => {
    const f = await render({ providerReady: false, state: { ...state, cli: { ...state.cli, installed: false } } });
    mock.installAgentSkill.mockResolvedValue(configured());
    try {
      expect(f.button("配置 Codex").disabled).toBe(false);
      await f.click("配置 Codex");
      expect(mock.installAgentSkill).toHaveBeenCalledWith("codex");
      expect(mock.installCli).not.toHaveBeenCalled();
      await f.click("配置模型"); expect(f.onOpenModels).toHaveBeenCalledOnce();
    } finally { await f.dispose(); }
  });

  it("keeps other clients available in one closed group", async () => {
    const f = await render({ state: { ...state, clients: [...state.clients, { ...state.clients[0], id: "cursor", legacyConfigured: false }] } });
    mock.installAgentSkill.mockResolvedValue(state);
    try {
      const details = f.container.querySelector<HTMLDetailsElement>(".coding-agent-other")!;
      expect(details.open).toBe(false);
      expect(details.textContent).toContain("Cursor");
      await act(async () => details.open = true);
      await f.click("配置 Cursor");
      expect(mock.installAgentSkill).toHaveBeenCalledWith("cursor");
    } finally { await f.dispose(); }
  });

  it("copies the configured tool command without changing the default or executing it", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    const f = await render({ state: configured() });
    try {
      await f.click("复制 Codex 使用命令"); expect(writeText).toHaveBeenCalledWith("$iterlay-cli");
      expect(mock.updateSettings).not.toHaveBeenCalled(); expect(mock.installAgentSkill).not.toHaveBeenCalled();
    } finally { await f.dispose(); }
  });

  it("keeps examples reachable and preserves non-generating export tasks", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    const f = await render({ state: configured() });
    try {
      await f.open("使用方法与示例"); await f.select("示例使用的工具", "claude-code");
      await f.click("复制检查任务");
      expect(writeText.mock.calls[0][0]).toMatch(/^\/iterlay-cli/u);
      expect(writeText.mock.calls[0][0]).toContain("不要创建画板");
      await f.select("示例任务", "deliver"); await f.click("复制导出任务");
      const prompt = writeText.mock.calls.at(-1)![0] as string;
      expect(prompt).toContain("不调用模型"); expect(prompt).toContain("field-starter.itb");
      expect(prompt).toContain("不使用 --overwrite");
      await f.click("导入已下载的画板包"); expect(f.onImportBoard).toHaveBeenCalledOnce();
      await f.click("查看画板与结果"); expect(f.onOpenBoards).toHaveBeenCalledOnce();
      expect(mock.installAgentSkill).not.toHaveBeenCalled(); expect(mock.updateSettings).not.toHaveBeenCalled();
    } finally { await f.dispose(); }
  });

  it("localizes the compact page and still copies the full English generation task", async () => {
    document.documentElement.lang = "en-US"; await loadUiTextCatalog();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    const f = await render({ state: configured() });
    try {
      expect(f.container.querySelector(".settings-group h3")?.textContent).toBe("General");
      await f.open("How to use & examples"); await f.select("Example coding tool", "claude-code");
      await f.select("Example task", "create"); await f.click("Copy generation task");
      const prompt = writeText.mock.calls[0][0] as string;
      expect(prompt).toMatch(/^\/iterlay-cli/u); expect(prompt).toContain("Do not ask again whether to start");
      expect(prompt).toContain("hero.png"); expect(mock.installCli).not.toHaveBeenCalled();
    } finally { await f.dispose(); }
  });

  it("preserves the chosen destination when saving a new board fails", async () => {
    const f = await render();
    try {
      const select = await f.select("CLI 默认画板", "chosen");
      expect(mock.updateSettings).toHaveBeenCalledWith({ cliDefaultBoardId: "chosen" });
      expect(select.value).toBe("chosen");
      mock.updateSettings.mockRejectedValue(new Error("磁盘不可写")); await f.select("CLI 默认画板", "");
      expect(select.value).toBe("chosen");
      expect(select.closest(".settings-row")?.querySelector('[role="alert"]')?.textContent).toContain("磁盘不可写");
    } finally { await f.dispose(); }
  });

  it("repairs the command-line environment directly from its setting row", async () => {
    const f = await render({ state: { ...state, cli: { ...state.cli, pathConfigured: false } } });
    mock.installCli.mockResolvedValue(state);
    try {
      const button = f.button("检查与修复"); expect(button.closest(".settings-row")?.textContent).toContain("需要配置");
      await f.click("检查与修复"); expect(mock.installCli).toHaveBeenCalledOnce();
      expect(button.closest(".settings-row")?.textContent).toContain("可用");
    } finally { await f.dispose(); }
  });

  it("can recover the tool list and preferences after initial detection fails", async () => {
    mock.getCodingAgentStatus.mockRejectedValueOnce(new Error("无法连接"));
    const f = await render();
    try {
      expect(f.container.querySelector('[role="alert"]')?.textContent).toBe("无法连接");
      await f.click("重新检测");
      expect(f.button("配置 Codex").disabled).toBe(false);
      expect(f.container.querySelector<HTMLSelectElement>('select[aria-label="默认编程工具"]')?.value).toBe("codex");
    } finally { await f.dispose(); }
  });

  it("keeps a runnable full-path CLI check command in maintenance", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    const f = await render();
    try {
      const details = await f.open("高级维护");
      expect(f.button("复制终端检查命令").closest("details")).toBe(details);
      await f.click("复制终端检查命令");
      expect(writeText.mock.calls[0][0]).toContain("'/test/bin/iterlay'");
      expect(writeText.mock.calls[0][0]).toContain("providers list --kind image --json");
    } finally { await f.dispose(); }
  });

  it("keeps removal in maintenance and requires confirmation for managed skills", async () => {
    const f = await render({ state: configured() });
    mock.removeAgentSkill.mockResolvedValue(state);
    try {
      const details = await f.open("高级维护");
      expect(f.button("移除配置").closest("details")).toBe(details);
      await f.click("移除配置"); expect(mock.removeAgentSkill).not.toHaveBeenCalled();
      const dialog = () => document.querySelector<HTMLElement>('[role="alertdialog"][data-confirmation]')!;
      expect(dialog().textContent).toContain("Codex");
      const buttons = () => dialog().querySelectorAll<HTMLButtonElement>("button");
      expect(buttons()).toHaveLength(2);
      await act(async () => buttons()[0].click());
      expect(mock.removeAgentSkill).not.toHaveBeenCalled();
      await f.click("移除配置");
      await act(async () => buttons()[1].click());
      expect(mock.removeAgentSkill).toHaveBeenCalledWith("codex");
    } finally { await f.dispose(); }
  });
});
