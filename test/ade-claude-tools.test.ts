import { describe, expect, it, vi } from "vitest";
import * as sdk from "@anthropic-ai/claude-agent-sdk";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createClaudeToolServer } from "../electron/agents/ade-claude.js";
import type { AdeRunOptions } from "../electron/agents/ade-types.js";

describe("Claude 官方 SDK 的宿主工具通道", () => {
  it("通过实际 MCP 连接列出参数约束并执行宿主工具，不启动模型", async () => {
    const execute = vi.fn(async () => ({ content: [{ type: "text" as const, text: '{"boardId":"board-1"}' }], details: {} }));
    const options: AdeRunOptions = { executable: "unused", cwd: "/unused", signal: new AbortController().signal,
      request: { instruction: "fixture", currentFields: [], referenceImages: [], workflowMode: "generate" },
      tools: [{ name: "get_board", description: "读取画板", label: "读取", parameters: { type: "object", properties: { boardId: { type: "string", minLength: 1 } }, required: ["boardId"] } as AdeRunOptions["tools"][number]["parameters"], execute }],
      onDelta: vi.fn(), onSession: vi.fn(), onTool: vi.fn(), interact: vi.fn() };
    const server = createClaudeToolServer(options, sdk);
    const client = new Client({ name: "iterlay-offline-test", version: "1" });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    try {
      await server.instance.connect(serverTransport); await client.connect(clientTransport);
      const tools = await client.listTools();
      expect(tools.tools[0].inputSchema).toMatchObject({ required: ["boardId"], properties: { boardId: { type: "string", minLength: 1 } } });
      expect(await client.callTool({ name: "get_board", arguments: { boardId: "board-1" } })).toMatchObject({ content: [{ text: '{"boardId":"board-1"}' }] });
      expect(execute).toHaveBeenCalledOnce();
    } finally { await client.close(); await server.instance.close(); }
  });
});
