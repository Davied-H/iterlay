import { beforeEach, describe, expect, it, vi } from "vitest";
import { runClaude } from "../electron/agents/ade-claude.js";
import type { AdeRunOptions } from "../electron/agents/ade-types.js";

const mocks = vi.hoisted(() => ({ query: vi.fn(), close: vi.fn(), closeServer: vi.fn() }));
vi.mock("@anthropic-ai/claude-agent-sdk", () => ({
  query: mocks.query,
  tool: (name: string, description: string, inputSchema: unknown, handler: unknown) => ({ name, description, inputSchema, handler }),
  createSdkMcpServer: (options: unknown) => ({ ...options as object, instance: { close: mocks.closeServer } })
}));

function stream(messages: unknown[]) {
  return Object.assign((async function* () { for (const message of messages) yield message; })(), { close: mocks.close });
}
function fixture() {
  const controller = new AbortController();
  const options: AdeRunOptions = { executable: "/cli/claude", cwd: "/managed/ade", signal: controller.signal,
    request: { instruction: "创建海报", currentFields: [], referenceImages: [], workflowMode: "generate", creationWorkflow: true },
    tools: [], onSession: vi.fn(async () => undefined), onDelta: vi.fn(), onTool: vi.fn(), interact: vi.fn(async () => ({ action: "submit" as const })) };
  return { options, controller };
}
beforeEach(() => {
  vi.clearAllMocks();
  mocks.query.mockImplementation(() => stream([
    { type: "system", subtype: "init", session_id: "claude-session" },
    { type: "stream_event", event: { type: "content_block_delta", delta: { type: "text_delta", text: "已完成" } } },
    { type: "assistant", message: { content: [{ type: "text", text: "已完成" }] } },
    { type: "result", subtype: "success", result: "已完成" }
  ]));
});

describe("Claude Agent SDK 驱动", () => {
  it("普通模式不传系统提示词或宿主 MCP，只发送原始用户要求", async () => {
    const f = fixture(); f.options.request.assistantMode = "normal";
    await runClaude(f.options);
    const { options, prompt } = mocks.query.mock.calls[0][0];
    expect(options).not.toHaveProperty("systemPrompt"); expect(options).not.toHaveProperty("mcpServers");
    const messages = []; for await (const message of prompt) messages.push(message);
    expect(messages[0].message.content).toEqual([{ type: "text", text: "创建海报" }]);
    expect(mocks.closeServer).not.toHaveBeenCalled();
  });
  it("使用检测到的 CLI 和原会话 ID，回复不重复追加", async () => {
    const f = fixture(); f.options.sessionId = "existing-session";
    await expect(runClaude(f.options)).resolves.toBe("已完成");
    expect(mocks.query.mock.calls[0][0].options).toMatchObject({ pathToClaudeCodeExecutable: "/cli/claude", resume: "existing-session",
      permissionMode: "default", cwd: "/managed/ade" });
    expect(f.options.onSession).toHaveBeenCalledWith("claude-session");
    expect(f.options.onDelta).toHaveBeenCalledOnce();
    expect(f.options.onDelta).toHaveBeenCalledWith("已完成");
    expect(mocks.close).toHaveBeenCalledOnce(); expect(mocks.closeServer).toHaveBeenCalledOnce();
  });

  it("将原生工具授权交给宿主，拒绝后返回 deny", async () => {
    const f = fixture(); vi.mocked(f.options.interact).mockResolvedValue({ action: "dismiss" });
    await runClaude(f.options);
    const permission = mocks.query.mock.calls[0][0].options.canUseTool;
    await expect(permission("Bash", { command: "fixture" }, {})).resolves.toMatchObject({ behavior: "deny" });
    expect(f.options.interact).toHaveBeenCalledWith(expect.objectContaining({ type: "confirm", description: expect.stringContaining("fixture") }));
    const before = vi.mocked(f.options.interact).mock.calls.length;
    await expect(permission("mcp__iterlay__get_board", {}, { mcpServer: { name: "iterlay", source: "sdk" } })).resolves.toMatchObject({ behavior: "allow" });
    expect(f.options.interact).toHaveBeenCalledTimes(before);
    await permission("mcp__iterlay__get_board", {}, { mcpServer: { name: "iterlay", source: "user" } });
    expect(f.options.interact).toHaveBeenCalledTimes(before + 1);
  });

  it("通过现有问答卡回复 AskUserQuestion", async () => {
    const f = fixture(); vi.mocked(f.options.interact).mockResolvedValue({ action: "submit", values: { "question-0": "蓝色", "__assistant-supplement__:question-0": "深蓝" } });
    await runClaude(f.options);
    const permission = mocks.query.mock.calls[0][0].options.canUseTool;
    await expect(permission("AskUserQuestion", { questions: [{ question: "主色是什么？", options: [{ label: "蓝色" }] }] }, {}))
      .resolves.toMatchObject({ behavior: "allow", updatedInput: { answers: { "主色是什么？": "蓝色, 深蓝" } } });
  });

  it("业务工具通过宿主执行，并保留真实任务回执", async () => {
    const f = fixture();
    const execute = vi.fn(async () => ({ content: [{ type: "text" as const, text: '{"generationId":"job-1"}' }], details: {} }));
    f.options.tools = [{ name: "generate_image", label: "生成", description: "生成", parameters: { type: "object", properties: { prompt: { type: "string" } }, required: ["prompt"] } as AdeRunOptions["tools"][number]["parameters"], execute }];
    await runClaude(f.options);
    const handler = mocks.query.mock.calls[0][0].options.mcpServers.iterlay.tools[0].handler;
    await expect(handler({ prompt: "海报" })).resolves.toMatchObject({ content: [{ text: '{"generationId":"job-1"}' }] });
    expect(f.options.onTool).toHaveBeenLastCalledWith(expect.objectContaining({ name: "generate_image", status: "completed", output: expect.stringContaining("job-1") }));
  });

  it("未返回 result 就断开时不把部分文本当作成功", async () => {
    const f = fixture(); mocks.query.mockReturnValue(stream([{ type: "stream_event", event: { delta: { type: "text_delta", text: "部分文本" } } }]));
    await expect(runClaude(f.options)).rejects.toThrow("返回结果前断开");
    expect(mocks.query).toHaveBeenCalledOnce(); expect(mocks.close).toHaveBeenCalledOnce();
  });

  it("上游返回错误时显示失败并清理 SDK 连接", async () => {
    const f = fixture(); mocks.query.mockReturnValue(stream([{ type: "result", subtype: "error_during_execution", errors: ["fixture failed"] }]));
    await expect(runClaude(f.options)).rejects.toThrow("fixture failed");
    expect(mocks.closeServer).toHaveBeenCalledOnce();
  });
});
