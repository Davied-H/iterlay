// @vitest-environment jsdom
import { act, createElement, useState, type ComponentProps } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Archive, Folder, FolderInput, Pencil, Pin } from "lucide-react";
import { ActionMenu } from "../src/components/ui/action-menu";
import { OverlayInteractionProvider } from "../src/components/ui/overlay-interaction";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
let host: HTMLDivElement;
let props: ComponentProps<typeof ActionMenu>;
let pin: ReturnType<typeof vi.fn>;
let rename: ReturnType<typeof vi.fn>;
let archive: ReturnType<typeof vi.fn>;
let move: ReturnType<typeof vi.fn>;
beforeEach(() => {
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
  pin = vi.fn(); rename = vi.fn(); archive = vi.fn(); move = vi.fn();
  props = { label: "Chat actions", trigger: createElement("button", { "aria-label": "Chat actions" }, "Open"), groups: [
    [{ id: "pin", label: "Pin", icon: Pin, shortcut: "P", onSelect: pin }, { id: "rename", label: "Rename", icon: Pencil, shortcut: "E", onSelect: rename }],
    [{ id: "archive", label: "Archive", icon: Archive, shortcut: "A", onSelect: archive }],
    [{ id: "move", label: "Move to project", icon: FolderInput, groups: [[{ id: "project", label: "Project", icon: Folder, onSelect: move }]] }]
  ] };
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.restoreAllMocks(); });
async function render(interactive = true) { await act(async () => root.render(createElement(OverlayInteractionProvider, { value: interactive }, createElement(ActionMenu, props)))); }
function trigger() { return host.querySelector("button")!; }
function menu() { return document.querySelector<HTMLElement>('[data-action-menu-content]')!; }
function item(text: string) { return [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(item => item.querySelector('.action-menu__label')?.textContent === text)!; }
async function open() { await act(async () => trigger().dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, button: 0 }))); }
async function key(value: string, modifiers: KeyboardEventInit = {}) { await act(async () => menu().dispatchEvent(new KeyboardEvent("keydown", { key: value, bubbles: true, ...modifiers }))); }

describe("custom action menu", () => {
  it("renders grouped icon actions and real shortcut hints with its own surface", async () => {
    await render(); await open();
    expect(menu().className).toBe("action-menu");
    expect(menu().getAttribute("aria-label")).toBe("Chat actions");
    expect(document.querySelectorAll('[role="separator"]')).toHaveLength(2);
    expect(item("Pin").querySelector('svg[aria-hidden="true"]')).not.toBeNull();
    expect(item("Pin").querySelector("kbd")?.textContent).toBe("P");
    expect(item("Rename").getAttribute("aria-keyshortcuts")).toBe("E");
    await act(async () => item("Pin").click());
    expect(pin).toHaveBeenCalledOnce();
    expect(menu()).toBeNull();
  });
  it("runs the hinted key while open, without intercepting command keys or composition", async () => {
    await render(); await open();
    await key("p", { metaKey: true });
    await key("p", { isComposing: true });
    expect(pin).not.toHaveBeenCalled();
    await key("P");
    expect(pin).toHaveBeenCalledOnce();
    expect(menu()).toBeNull();
    await act(async () => trigger().dispatchEvent(new KeyboardEvent("keydown", { key: "a", bubbles: true })));
    expect(archive).not.toHaveBeenCalled();
  });
  it("ignores disabled shortcut actions and supports submenu selection", async () => {
    props.groups[0][0].disabled = true;
    await render(); await open();
    await key("p");
    expect(pin).not.toHaveBeenCalled();
    expect(item("Pin").hasAttribute("data-disabled")).toBe(true);
    await act(async () => item("Move to project").click());
    expect(document.querySelectorAll('[data-action-menu-content]')).toHaveLength(2);
    await act(async () => item("Project").click());
    expect(move).toHaveBeenCalledOnce();
    expect(menu()).toBeNull();
  });
  it("closes on Escape and restores focus to the original trigger", async () => {
    await render(); await open();
    await key("Escape");
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 10)); });
    expect(menu()).toBeNull();
    expect(document.activeElement).toBe(trigger());
  });
  it("preserves focus on the inline editor opened by a rename action", async () => {
    function Harness() {
      const [editing, setEditing] = useState(false);
      return createElement("div", null, editing ? createElement("input", { autoFocus: true, "aria-label": "New title" }) : null,
        createElement(ActionMenu, { ...props, groups: [[{ id: "rename", label: "Rename", icon: Pencil, shortcut: "E", restoreFocus: false, onSelect: () => setEditing(true) }]] }));
    }
    await act(async () => root.render(createElement(Harness)));
    await open(); await key("e");
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 10)); });
    expect(menu()).toBeNull();
    expect(document.activeElement?.getAttribute("aria-label")).toBe("New title");
  });
  it("closes both menu levels when the workspace becomes inert", async () => {
    await render(); await open();
    await act(async () => item("Move to project").click());
    expect(document.querySelectorAll('[data-action-menu-content]')).toHaveLength(2);
    await render(false);
    expect(menu()).toBeNull();
    await render(true);
    expect(menu()).toBeNull();
  });
});
