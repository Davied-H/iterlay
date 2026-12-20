// @vitest-environment jsdom

import { act, createElement, type ComponentProps } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("@xyflow/react", () => ({
  useStore: (selector: (state: { transform: number[]; nodes: never[] }) => unknown) => selector({
    transform: [0, 0, 1],
    nodes: []
  }),
  useReactFlow: () => ({
    zoomIn: vi.fn(),
    zoomOut: vi.fn(),
    zoomTo: vi.fn(),
    fitView: vi.fn(),
    getNodes: () => [],
    getEdges: () => []
  })
}));

import { TopBar } from "../src/components/workbench/TopBar";

let container: HTMLDivElement | undefined;
let root: ReturnType<typeof createRoot> | undefined;

afterEach(async () => {
  if (root) await act(async () => root?.unmount());
  container?.remove();
  document.querySelectorAll("[data-radix-popper-content-wrapper]").forEach((element) => element.remove());
  container = undefined;
  root = undefined;
});

function createTopBarProps(): ComponentProps<typeof TopBar> {
  return {
    historyOpen: false,
    commentOpen: false,
    boardName: "测试画板",
    boards: [],
    onOpenLibrary: vi.fn(),
    onOpenBoard: vi.fn(),
    onPrefetchBoard: vi.fn(),
    onCreateBoard: vi.fn(),
    onRenameBoard: vi.fn(),
    canBatchDownload: false,
    onBatchDownload: vi.fn(),
    onExportBoard: vi.fn(),
    canUndo: false,
    canRedo: false,
    onUndo: vi.fn(),
    onRedo: vi.fn(),
    onToggleHistory: vi.fn(),
    galleryAvailable: false,
    galleryShortcutEnabled: false,
    onOpenGallery: vi.fn(),
    onToggleComment: vi.fn(),
    onOpenImageTrash: vi.fn(),
    onOpenShortcutHelp: vi.fn(),
    onReplayTour: vi.fn()
  } satisfies ComponentProps<typeof TopBar>;
}

describe("workspace top bar library tooltip", () => {
  it("closes and releases focus before opening the board library", async () => {
    const onOpenLibrary = vi.fn();
    const props = { ...createTopBarProps(), onOpenLibrary };

    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    await act(async () => root?.render(createElement(TopBar, props)));

    const trigger = container.querySelector<HTMLButtonElement>('button[aria-label="打开画板库"]');
    await act(async () => trigger?.focus());
    expect(document.querySelector('[role="tooltip"]')).not.toBeNull();

    await act(async () => trigger?.click());
    expect(onOpenLibrary).toHaveBeenCalledOnce();
    expect(document.activeElement).not.toBe(trigger);
    expect(document.querySelector('[role="tooltip"]')).toBeNull();
  });

  it("shows the active board details on focus and dismisses them when switching boards", async () => {
    const board = {
      id: "field", name: "FIELD · 便携音箱视觉探索", imageCount: 4,
      createdAt: "2026-12-01T08:00:00.000Z", updatedAt: "2026-12-04T07:00:00.000Z"
    };
    const onOpenBoard = vi.fn();
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    await act(async () => root?.render(createElement(TopBar, {
      ...createTopBarProps(), boardName: board.name, activeBoardId: board.id, boards: [board], onOpenBoard
    })));

    const trigger = container.querySelector<HTMLButtonElement>('[data-tour="board-switcher"]');
    await act(async () => trigger?.focus());
    const details = document.querySelector('[role="tooltip"]');
    expect(details?.textContent).toContain(board.name);
    expect(details?.textContent).toContain("4 张图片");
    expect(details?.textContent).toContain("创建时间");
    expect(details?.querySelector('time')?.dateTime).toBe(board.createdAt);
    expect(details?.querySelectorAll('time')[1]?.dateTime).toBe(board.updatedAt);

    await act(async () => trigger?.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true })));
    expect(document.querySelector('[role="tooltip"]')).toBeNull();
    const menu = document.querySelector('[role="menu"][data-state="open"]');
    expect(menu).not.toBeNull();
    const boardItem = menu?.querySelector<HTMLElement>('[role="menuitemradio"]');
    expect(boardItem).not.toBeNull();
    await act(async () => boardItem?.click());
    expect(onOpenBoard).toHaveBeenCalledWith(board.id);
  });

});

it.each([["Codex", "codex"], ["Claude Code", "claude-code"]])("选择 %s 并确认后才交接", async (name, agent) => {
  const onContinueInAgent = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root?.render(createElement(TopBar, { ...createTopBarProps(), onContinueInAgent })));
  const button = container.querySelector<HTMLButtonElement>('[aria-label="在 Agent 中继续"]')!;
  await act(async () => button.click());
  const dialog = document.querySelector<HTMLElement>('[role="dialog"]')!;
  expect(dialog.textContent).toContain("测试画板");
  const confirm = () => [...dialog.querySelectorAll("button")].find(item => item.textContent === "打开 " + name)!;
  await act(async () => dialog.querySelector<HTMLButtonElement>(`[role="radio"][aria-label="${name}"]`)!.click());
  const input = dialog.querySelector("textarea")!;
  if (agent === "codex") {
    const preset = [...dialog.querySelectorAll("button")].find(item => item.textContent === "视频分镜")!;
    await act(async () => preset.click());
    expect(input.value).toContain("15 秒");
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(input, "  改成 10 秒  ");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
  }
  expect(onContinueInAgent).not.toHaveBeenCalled();
  await act(async () => confirm().click());
  expect(onContinueInAgent).toHaveBeenCalledWith(agent, agent === "codex" ? "改成 10 秒" : undefined);
  expect(dialog.isConnected).toBe(true);
  expect(input.value.trim()).toBe(agent === "codex" ? "改成 10 秒" : "");
  await act(async () => confirm().click());
  expect(document.querySelector('[role="dialog"]')).toBeNull();
  await act(async () => root?.render(createElement(TopBar, { ...createTopBarProps(), onContinueInAgent, agentBusy: true })));
  expect(button.disabled).toBe(true);
});
