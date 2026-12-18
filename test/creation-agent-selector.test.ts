// @vitest-environment jsdom
import { act, createElement, type ComponentProps } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CreationAgentSelector } from "../src/components/workbench/CreationAgentSelector";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const originalScroll = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "scrollIntoView");
let root: Root;
let host: HTMLDivElement;
let listModels: ReturnType<typeof vi.fn>;
let props: ComponentProps<typeof CreationAgentSelector>;
const providers = [
  { id: "text-a", name: "Service A", type: "openai-compatible" as const, baseUrl: "", model: "chat-a" },
  { id: "text-b", name: "Service B", type: "openai-compatible" as const, baseUrl: "", model: "chat-b" }
];
beforeEach(() => {
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
  Object.defineProperty(HTMLElement.prototype, "scrollIntoView", { configurable: true, value: vi.fn() });
  listModels = vi.fn().mockResolvedValue([{ id: "codex-default", label: "Default model", isDefault: true }, { id: "codex-other", label: "Other model" }]);
  vi.stubGlobal("imageWorkbench", { listCreationAgentModels: listModels });
  props = { value: "codex", statuses: [{ id: "pi", available: true }, { id: "codex", available: true }, { id: "claude-code", available: false }],
    busy: false, locked: false, loading: false, textProviders: providers, textProviderId: "text-a", onSelect: vi.fn(), onRefresh: vi.fn(), onSettings: vi.fn() };
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.restoreAllMocks(); vi.unstubAllGlobals();
  if (originalScroll) Object.defineProperty(HTMLElement.prototype, "scrollIntoView", originalScroll);
  else Reflect.deleteProperty(HTMLElement.prototype, "scrollIntoView");
});
async function render(patch: Partial<typeof props> = {}) { props = { ...props, ...patch }; await act(async () => root.render(createElement(CreationAgentSelector, props))); }
function trigger(): HTMLButtonElement { return host.querySelector<HTMLButtonElement>('[aria-label="选择 Agent 和模型"]')!; }
async function open() { await act(async () => trigger().dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, button: 0 }))); }
function agentRow(name: string): HTMLElement { return [...document.querySelectorAll<HTMLElement>('[role="menuitem"][aria-haspopup="menu"]')].find(item => item.textContent?.includes(name))!; }
function modelRow(name: string): HTMLElement { return [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(item => item.querySelector('.creation-agent-menu-label > span')?.textContent === name)!; }

describe("combined agent and model selector", () => {
  it("shows the actual default model with the agent logo in one trigger", async () => {
    await render();
    expect(host.querySelectorAll("button")).toHaveLength(1);
    expect(trigger().textContent).toBe("Default model");
    expect(trigger().querySelector('[data-agent-logo="codex"]')).not.toBeNull();
    expect(trigger().title).toBe("Codex · Default model");
    expect(listModels).toHaveBeenCalledWith("codex");
    await render({ model: "codex-other" });
    expect(trigger().textContent).toBe("Other model");
    expect(listModels).toHaveBeenCalledTimes(1);
  });
  it("browses agents without applying a change and commits only the selected model", async () => {
    await render({ value: "pi" });
    expect(listModels).not.toHaveBeenCalled();
    await open();
    expect(agentRow("Claude Code").hasAttribute("data-disabled")).toBe(true);
    await act(async () => agentRow("Codex").click());
    expect(listModels).toHaveBeenCalledWith("codex");
    expect(props.onSelect).not.toHaveBeenCalled();
    expect(trigger().textContent).toBe("chat-a");
    await act(async () => modelRow("Other model").click());
    expect(props.onSelect).toHaveBeenCalledTimes(1);
    expect(props.onSelect).toHaveBeenCalledWith({ agent: "codex", model: "codex-other" });
    expect(document.querySelector('[role="menu"]')).toBeNull();
  });
  it("opens the model level and selects a model with the keyboard", async () => {
    await render({ locked: true });
    await act(async () => trigger().dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })));
    await act(async () => { const row = agentRow("Codex"); row.focus(); row.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })); });
    await act(async () => { const row = modelRow("Other model"); row.focus(); row.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); });
    expect(props.onSelect).toHaveBeenCalledWith({ agent: "codex", model: "codex-other" });
  });
  it("keeps the current agent's model submenu available in a bound chat", async () => {
    await render({ locked: true }); await open();
    expect(agentRow("Pi Agent").hasAttribute("data-disabled")).toBe(true);
    expect(agentRow("Codex").hasAttribute("data-disabled")).toBe(false);
    await act(async () => agentRow("Codex").click());
    await act(async () => modelRow("Other model").click());
    expect(props.onSelect).toHaveBeenCalledWith({ agent: "codex", model: "codex-other" });
  });
  it("routes Pi model selection to its configured text provider", async () => {
    await render({ value: "pi" }); await open();
    await act(async () => agentRow("Pi Agent").click());
    await act(async () => modelRow("chat-b").click());
    expect(props.onSelect).toHaveBeenCalledWith({ agent: "pi", textProviderId: "text-b" });
    await render({ textProviderId: "text-b" });
    expect(trigger().textContent).toBe("chat-b");
    expect(trigger().querySelector('[data-agent-logo="pi"]')).not.toBeNull();
  });
  it("allows model catalog retry while preserving the configured model", async () => {
    listModels.mockRejectedValueOnce(new Error("offline"));
    await render({ model: "saved-model" }); await open();
    await act(async () => agentRow("Codex").click());
    expect(document.querySelector('[role="alert"]')?.textContent).toContain("模型目录加载失败");
    expect(trigger().textContent).toBe("saved-model");
    const refresh = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(item => item.textContent === "刷新模型列表")!;
    await act(async () => refresh.click());
    expect(listModels).toHaveBeenCalledTimes(2);
    expect(document.querySelector('[role="alert"]')).toBeNull();
    expect(modelRow("Other model")).toBeDefined();
  });
  it("supports the agent's configuration without inventing a model name", async () => {
    listModels.mockResolvedValue([]);
    await render({ value: "claude-code" }); await open();
    expect(trigger().textContent).toBe("Agent 默认模型");
    expect(trigger().querySelector('[data-agent-logo="claude-code"]')).not.toBeNull();
    await act(async () => agentRow("Claude Code").click());
    await act(async () => modelRow("跟随 Agent 配置").click());
    expect(props.onSelect).toHaveBeenCalledWith({ agent: "claude-code" });
  });
  it("offers settings when Pi has no configured models and disables changes during execution", async () => {
    await render({ value: "pi", textProviders: [] }); await open();
    await act(async () => agentRow("Pi Agent").click());
    expect(document.body.textContent).toContain("尚未配置对话模型");
    const settings = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(item => item.textContent === "管理模型")!;
    await act(async () => settings.click());
    expect(props.onSettings).toHaveBeenCalledOnce();
    await render({ busy: true });
    expect(trigger().disabled).toBe(true);
  });
  it("does not let an old agent's delayed catalog replace the current trigger", async () => {
    let resolve!: (models: { id: string; label: string; isDefault: boolean }[]) => void;
    listModels.mockImplementationOnce(() => new Promise(value => { resolve = value; }));
    await render();
    await render({ value: "pi" });
    await act(async () => resolve([{ id: "delayed", label: "Delayed model", isDefault: true }]));
    expect(trigger().textContent).toBe("chat-a");
    expect(trigger().querySelector('[data-agent-logo="pi"]')).not.toBeNull();
  });
});
