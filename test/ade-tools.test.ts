import { describe, expect, it, vi } from "vitest";
import { executeAdeTool } from "../electron/agents/ade-tools.js";
import type { AdeRunOptions } from "../electron/agents/ade-types.js";
import { validateSceneCollaborationRequest } from "../electron/application/assistant-request.js";

describe("ADE 工具与请求边界", () => {
  it("代码产物身份来自完整回执，不受展示日志截断影响", async () => {
    const onTool = vi.fn();
    const options: AdeRunOptions = { executable: "unused", cwd: "/unused", signal: new AbortController().signal,
      request: { instruction: "fixture", workflowMode: "generate", referenceImages: [], currentFields: [] },
      tools: [{ name: "create_canvas", label: "Canvas", description: "Canvas", parameters: {} as AdeRunOptions["tools"][number]["parameters"],
        execute: vi.fn(async () => ({ content: [{ type: "text" as const, text: JSON.stringify({ code: "x".repeat(20_000), id: "canvas-1" }) }], details: {} })) }],
      onTool, onDelta: vi.fn(), onSession: vi.fn(), interact: vi.fn() };
    await executeAdeTool(options, "call-1", "create_canvas", { boardId: "board-1", code: "test" });
    expect(onTool).toHaveBeenLastCalledWith(expect.objectContaining({ status: "completed",
      boardArtifact: { kind: "canvas", boardId: "board-1", nodeId: "canvas-1" } }));
    expect(onTool.mock.calls.at(-1)![0].output.length).toBeLessThan(8001);
  });

  it.each(["pi", "codex", "claude-code"])("保留有效的首页执行 Agent %s", agentRuntime => {
    expect(validateSceneCollaborationRequest({ instruction: "fixture", workflowMode: "generate", referenceImages: [], currentFields: [],
      creationWorkflow: true, agentRuntime }).agentRuntime).toBe(agentRuntime);
  });

  it("拒绝未知 Agent，也不允许其他助手入口冒用外部 Agent", () => {
    const request = { instruction: "fixture", workflowMode: "generate", referenceImages: [], currentFields: [] };
    expect(() => validateSceneCollaborationRequest({ ...request, creationWorkflow: true, agentRuntime: "unknown" })).toThrow("有效的创作 Agent");
    expect(() => validateSceneCollaborationRequest({ ...request, agentRuntime: "codex" })).toThrow("有效的创作 Agent");
  });
});
