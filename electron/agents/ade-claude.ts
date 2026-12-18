import { z } from "zod";
import { sanitizeAssistantToolDetails } from "../../shared/assistant-display.js";
import type { SceneAssistantInteractionField } from "../../shared/types.js";
import { adeInstructions, adePrompt, interactionAnswers, object, type AdeRunOptions } from "./ade-types.js";
import { executeAdeTool } from "./ade-tools.js";

export function createClaudeToolServer(options: AdeRunOptions, sdk: typeof import("@anthropic-ai/claude-agent-sdk")) {
  return sdk.createSdkMcpServer({ name: "iterlay", version: "1.0.0", tools: options.tools.map(definition => {
    const schema = z.fromJSONSchema(JSON.parse(JSON.stringify(definition.parameters)));
    if (!(schema instanceof z.ZodObject)) throw new Error(`工具参数不是对象：${definition.name}`);
    return sdk.tool(definition.name, definition.description, schema.shape, async args => {
      try { const result = await executeAdeTool(options, crypto.randomUUID(), definition.name, args); return { content: result.content }; }
      catch (error) { return { content: [{ type: "text" as const, text: sanitizeAssistantToolDetails(String(error)) }], isError: true }; }
    });
  }) });
}

export async function runClaude(options: AdeRunOptions): Promise<string> {
  options.onActivity?.("正在连接 Claude Code…");
  const sdk = await import("@anthropic-ai/claude-agent-sdk");
  options.signal.throwIfAborted();
  const controller = new AbortController();
  const cancel = (): void => controller.abort();
  const normal = options.request.assistantMode === "normal";
  const server = normal ? undefined : createClaudeToolServer(options, sdk);
  let text = "";
  let finalText = "";
  let sawResult = false;
  const nativeTools = new Map<string, string>();
  const prompt: AsyncIterable<import("@anthropic-ai/claude-agent-sdk").SDKUserMessage> = {
    async *[Symbol.asyncIterator]() {
      yield { type: "user", session_id: options.sessionId ?? "", parent_tool_use_id: null,
        message: { role: "user", content: [
          { type: "text", text: adePrompt(options.request, !options.sessionId) },
          ...options.request.referenceImages.map(image => ({ type: "image" as const, source: { type: "base64" as const,
            media_type: image.mimeType as "image/png" | "image/jpeg" | "image/gif" | "image/webp", data: image.dataBase64 } }))
        ] } };
    }
  };
  const run = sdk.query({ prompt, options: {
    ...(options.request.agentModel ? { model: options.request.agentModel } : {}),
    cwd: options.cwd, pathToClaudeCodeExecutable: options.executable, resume: options.sessionId,
    abortController: controller, includePartialMessages: true, permissionMode: "default",
    settingSources: ["user", "project"],
    tools: ["Read", "Glob", "Grep", "Bash", "Write", "Edit", "AskUserQuestion"],
    ...(normal ? {} : { systemPrompt: { type: "preset" as const, preset: "claude_code" as const, append: adeInstructions(options.request) },
      mcpServers: { iterlay: server! } }),
    canUseTool: async (name, input, context) => {
      options.signal.throwIfAborted();
      if (context.mcpServer?.name === "iterlay" && context.mcpServer.source === "sdk") return { behavior: "allow", updatedInput: input };
      if (name === "AskUserQuestion" && Array.isArray(input.questions)) {
        const questions = input.questions.map(object);
        const fields: SceneAssistantInteractionField[] = questions.map((question, index) => ({
          id: `question-${index}`, label: String(question.question), type: Array.isArray(question.options) ? "select" : "textarea", required: true,
          multiple: question.multiSelect === true,
          ...(Array.isArray(question.options) ? { options: question.options.map(option => ({ label: String(object(option).label), value: String(object(option).label) })) } : {})
        }));
        const response = await options.interact({ type: "form", title: "Claude Code 需要补充信息", fields });
        if (response.action !== "submit") return { behavior: "deny", message: "用户取消了本次问答。" };
        return { behavior: "allow", updatedInput: { ...input, answers: Object.fromEntries(questions.map((question, index) => {
          return [String(question.question), interactionAnswers(response.values, `question-${index}`).join(", ")];
        })) } };
      }
      const response = await options.interact({ type: "confirm", title: "Claude Code 请求执行授权",
        description: `${name}\n${sanitizeAssistantToolDetails(input)}`, confirmLabel: "允许本次", cancelLabel: "拒绝" });
      return response.action === "submit" ? { behavior: "allow", updatedInput: input } : { behavior: "deny", message: "用户拒绝了本次操作。" };
    }
  } });
  options.signal.addEventListener("abort", cancel, { once: true });
  if (options.signal.aborted) cancel();
  try {
    for await (const incoming of run) {
      options.signal.throwIfAborted();
      const message = object(incoming);
      if (message.type === "system" && message.subtype === "init" && typeof message.session_id === "string") { await options.onSession(message.session_id); options.onActivity?.("正在等待 Agent 回复…"); }
      if (message.type === "stream_event") {
        const event = object(message.event), delta = object(event.delta);
        if (delta.type === "thinking_delta" && typeof delta.thinking === "string") options.onReasoningSummary?.(delta.thinking);
        if (delta.type === "text_delta" && typeof delta.text === "string") { if (!text) options.onActivity?.("正在回复…"); text += delta.text; options.onDelta(delta.text); }
      }
      if (message.type === "assistant") {
        const content = object(message.message).content;
        if (Array.isArray(content)) for (const block of content.map(object)) {
          if (block.type === "text" && typeof block.text === "string") finalText = block.text;
          if (block.type === "tool_use" && typeof block.name === "string" && !block.name.startsWith("mcp__iterlay__")) {
            nativeTools.set(String(block.id), block.name);
            options.onTool({ id: String(block.id), name: block.name, ...(block.name.startsWith("mcp__") ? { server: block.name.split("__")[1] } : {}), status: "running", input: sanitizeAssistantToolDetails(block.input) });
          }
        }
        if (message.error) throw new Error(sanitizeAssistantToolDetails(message.error));
      }
      if (message.type === "user") {
        const content = object(message.message).content;
        if (Array.isArray(content)) for (const block of content.map(object)) {
          const name = nativeTools.get(String(block.tool_use_id));
          if (block.type === "tool_result" && name) options.onTool({ id: String(block.tool_use_id), name,
            status: block.is_error ? "error" : "completed", output: sanitizeAssistantToolDetails(block.content) });
        }
      }
      if (message.type === "result") {
        sawResult = true;
        if (message.subtype !== "success" || message.is_error === true) throw new Error(sanitizeAssistantToolDetails(message.errors ?? message.result ?? "Claude Code 执行失败。"));
        if (typeof message.result === "string") finalText = message.result;
      }
    }
    if (!sawResult) throw new Error("Claude Code 在返回结果前断开，请检查原会话后再继续。");
    if (!text && finalText) options.onDelta(finalText);
    return finalText || text;
  } finally { options.signal.removeEventListener("abort", cancel); run.close(); await server?.instance.close(); }
}
