import { describe, expect, it, vi } from "vitest";
import { collaboratePlainStreamWith } from "../electron/providers/plain-assistant.js";
import { stripNormalContext } from "../shared/assistant-mode.js";
import { validateSceneCollaborationRequest } from "../electron/application/assistant-request.js";
import { adeInstructions, adePrompt } from "../electron/agents/ade-types.js";
import type { CollaborateSceneRequest } from "../shared/types.js";

function request(): CollaborateSceneRequest {
  return { assistantMode: "normal", creationWorkflow: true, agentMode: true, assistantSurface: "canvas-prompt", instruction: "hello",
    workflowMode: "generate", locale: "zh-CN", currentFields: [{ label: "目标画板", value: "secret-board" }],
    memoryQuery: { boardId: "secret-board" }, memoryContext: [{ id: "memory", kind: "semantic", scope: "global", content: "记忆内容", confidence: 1, evidenceCount: 1, lastReinforcedAt: "2026-12-10" }],
    conversation: [{ role: "user", content: "上一句" }, { role: "assistant", content: "上一条回复" }],
    referenceImages: [] };
}

describe("普通模式不注入应用上下文", () => {
  it("Pi 只发送原始消息和当前模式的对话，不创建系统消息或工具提示词", async () => {
    const completeStream = vi.fn(async (_messages, _options, delta) => { delta("raw reply"); return "raw reply"; });
    const onDelta = vi.fn();
    expect(await collaboratePlainStreamWith({ completeStream, complete: vi.fn() }, request(), onDelta)).toEqual({ message: "raw reply", fields: [], intent: "chat" });
    expect(completeStream.mock.calls[0][0]).toEqual([{ role: "user", content: "上一句" }, { role: "assistant", content: "上一条回复" }, { role: "user", content: "hello" }]);
    expect(onDelta).toHaveBeenCalledWith("raw reply");
  });

  it("主进程清除来自旧前端的画板、模板、语言及记忆上下文", () => {
    const prepared = validateSceneCollaborationRequest(request());
    expect(prepared.currentFields).toEqual([]);
    for (const key of ["memoryContext", "memoryQuery", "assistantSurface", "locale", "generationSettings", "agentMode", "assistantScenario"]) expect(prepared).not.toHaveProperty(key);
    expect(prepared.recordInHistory).toBe(false);
    expect(adeInstructions(prepared)).toBe(""); expect(adePrompt(prepared, true)).toBe("hello");
  });

  it("主动附图只发送图片像素，不附带受管路径或节点身份", async () => {
    const input = request(); input.referenceImages = [{ name: "用户图片", mimeType: "image/png", dataBase64: "YQ==", imagePath: "/private/image.png", sourceNodeId: "node-1" }];
    const clean = stripNormalContext(input);
    expect(clean.referenceImages[0]).not.toHaveProperty("imagePath");
    expect(clean.referenceImages[0]).not.toHaveProperty("sourceNodeId");
    const completeStream = vi.fn(async () => "reply");
    await collaboratePlainStreamWith({ completeStream, complete: vi.fn() }, clean, vi.fn());
    expect(vi.mocked(completeStream).mock.calls[0]).toBeDefined();
    expect(JSON.stringify(completeStream.mock.calls)).not.toContain("/private");
    expect(JSON.stringify(completeStream.mock.calls)).toContain("data:image/png;base64,YQ==");
  });

  it("拒绝无效模式和上下文版本", () => {
    expect(() => validateSceneCollaborationRequest({ ...request(), assistantMode: "other" })).toThrow("助手模式无效");
    expect(() => validateSceneCollaborationRequest({ ...request(), contextGeneration: -1 })).toThrow("上下文版本无效");
    expect(() => validateSceneCollaborationRequest({ ...request(), contextGeneration: 1.5 })).toThrow("上下文版本无效");
  });
});
