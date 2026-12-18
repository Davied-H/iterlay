// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AssistantProcessDetails } from "../src/components/assistant/AssistantMessageDetails";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let host: HTMLDivElement;
let root: Root;
beforeEach(() => { host = document.createElement("div"); document.body.append(host); root = createRoot(host); });
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.restoreAllMocks(); });
async function render(status: "running" | "completed" = "completed") {
  await act(async () => root.render(createElement(AssistantProcessDetails, { calls: [{ id: "tool", name: "inspect", status, input: "{}", output: status === "completed" ? "done" : undefined }] })));
}
function header() { return host.querySelector<HTMLButtonElement>('.assistant-chain-trigger')!; }

describe("assistant process disclosure continuity", () => {
  it("keeps the same tool subtree and expansion state while closing and reopening", async () => {
    await render();
    expect(host.querySelector('.assistant-tool')).toBeNull();
    await act(async () => header().click());
    const tool = host.querySelector<HTMLDetailsElement>('.assistant-tool')!;
    expect(tool).not.toBeNull();
    tool.open = true;
    await act(async () => header().click());
    expect(header().getAttribute('aria-expanded')).toBe('false');
    expect(host.querySelector('.assistant-tool')).toBe(tool);
    await act(async () => header().click());
    expect(host.querySelector('.assistant-tool')).toBe(tool);
    expect(tool.open).toBe(true);
  });
  it("associates the trigger with the actual disclosure and makes closed details inert", async () => {
    await render(); await act(async () => header().click());
    const content = document.getElementById(header().getAttribute('aria-controls') ?? 'missing');
    expect(content).not.toBeNull();
    expect(content!.contains(host.querySelector('.assistant-tool'))).toBe(true);
    await act(async () => header().click());
    expect(content?.getAttribute('aria-hidden')).toBe('true');
    expect(content?.hasAttribute('inert')).toBe(true);
  });
  it("draws completion only for a live running-to-completed transition", async () => {
    await render();
    const icon = () => header().querySelector<HTMLElement>('[data-completion-state]')!;
    expect(icon().getAttribute('data-completion-state')).toBe('completed');
    expect(icon().getAttribute('data-completion-animate')).toBe('false');
    await render("running");
    expect(icon().getAttribute('data-completion-state')).toBe('running');
    await render("completed");
    expect(icon().getAttribute('data-completion-animate')).toBe('true');
    await act(async () => { const end = new Event("animationend", { bubbles: true }); Object.defineProperty(end, "animationName", { value: "assistant-completion-check" }); icon().dispatchEvent(end); });
    expect(icon().getAttribute('data-completion-animate')).toBe('false');
    await act(async () => header().click());
    await act(async () => header().click());
    expect(icon().getAttribute('data-completion-animate')).toBe('false');
  });
  it("does not present a failed or cancelled tool as completed", async () => {
    for (const status of ["error", "cancelled"] as const) {
      await act(async () => root.render(createElement(AssistantProcessDetails, { calls: [{ id: "t", name: "inspect", status }] })));
      expect(header().querySelector('[data-completion-state]')?.getAttribute('data-completion-state')).toBe(status);
      expect(header().querySelector('.assistant-completion-icon__check')).toBeNull();
    }
  });
  it("stops hidden tool timers without discarding their UI", async () => {
    const timer = vi.spyOn(window, "setInterval");
    const clear = vi.spyOn(window, "clearInterval");
    await act(async () => root.render(createElement(AssistantProcessDetails, { calls: [{ id: "t", name: "inspect", status: "running", startedAt: Date.now() }] })));
    expect(timer).not.toHaveBeenCalled();
    await act(async () => header().click());
    expect(timer).toHaveBeenCalledTimes(1);
    const tool = host.querySelector('.assistant-tool');
    await act(async () => header().click());
    expect(clear).toHaveBeenCalledOnce();
    expect(host.querySelector('.assistant-tool')).toBe(tool);
  });

});
