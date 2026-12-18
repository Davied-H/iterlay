import { sanitizeAssistantToolDetails } from "../../shared/assistant-display.js";
import type { SceneAssistantInteractionField } from "../../shared/types.js";
import { AdeJsonRpc } from "./ade-json-rpc.js";
import { adeInstructions, adePrompt, interactionAnswers, object, type AdeRunOptions } from "./ade-types.js";
import { executeAdeTool } from "./ade-tools.js";

export async function runCodex(options: AdeRunOptions): Promise<string> {
  options.onActivity?.("正在连接 Codex…");
  let resolve!: (value: string) => void;
  let reject!: (error: Error) => void;
  let text = "";
  let threadId = "";
  let turnId = "";
  let finalText = "";
  const completed = new Promise<string>((ok, fail) => { resolve = ok; reject = fail; });
  // 初始化失败时 completed 也可能被连接关闭拒绝，始终保留拒绝处理器。
  void completed.catch(() => undefined);
  const rpc = new AdeJsonRpc(options.executable, ["app-server", "--listen", "stdio://"], options.cwd, {
    error: reject,
    notification: (method, params) => {
      if (threadId && typeof params.threadId === "string" && params.threadId !== threadId) return;
      if (method === "item/agentMessage/delta" && typeof params.delta === "string") {
        if (!text) options.onActivity?.("正在回复…");
        text += params.delta; options.onDelta(params.delta);
      }
      if (method === "item/reasoning/summaryTextDelta" && typeof params.delta === "string") { options.onActivity?.("正在思考…"); options.onReasoningSummary?.(params.delta); }
      if (method === "item/reasoning/summaryPartAdded" && Number(params.summaryIndex) > 0) options.onReasoningSummary?.("\n\n");
      if (method === "item/mcpToolCall/progress" && typeof params.message === "string") options.onActivity?.(sanitizeAssistantToolDetails(params.message));
      if (method === "item/started" || method === "item/completed") {
        const item = object(params.item);
        if (item.type === "agentMessage" && typeof item.text === "string") finalText = item.text;
        if (["commandExecution", "fileChange", "mcpToolCall", "webSearch"].includes(String(item.type))) {
          options.onTool({ id: String(item.id), name: String(item.tool ?? item.type),
            ...(typeof item.server === "string" ? { server: item.server } : {}),
            status: method === "item/started" ? "running" : ["cancelled", "interrupted"].includes(String(item.status)) ? "cancelled" : ["failed", "declined"].includes(String(item.status)) ? "error" : "completed",
            input: sanitizeAssistantToolDetails(item.command ?? item.arguments ?? item.query ?? item.changes),
            ...(method === "item/completed" ? { output: sanitizeAssistantToolDetails(item.aggregatedOutput ?? item.result ?? item.error) } : {}) });
        }
      }
      if (method === "turn/completed") {
        const turn = object(params.turn);
        if (turn.status === "completed") {
          if (!text && finalText) options.onDelta(finalText);
          resolve(finalText || text);
        } else reject(new Error(String(object(turn.error).message ?? (turn.status === "interrupted" ? "执行已停止。" : "Codex 执行失败。"))));
      }
      if (method === "error" && params.willRetry !== true) reject(new Error(sanitizeAssistantToolDetails(object(params.error).message ?? "Codex 执行失败。")));
    },
    request: async (method, params) => {
      options.signal.throwIfAborted();
      if (threadId && typeof params.threadId === "string" && params.threadId !== threadId) throw new Error("不允许跨聊天执行工具。");
      if (method === "item/tool/call") {
        try {
          const result = await executeAdeTool(options, String(params.callId), String(params.tool), params.arguments);
          return { contentItems: result.content.map(item => item.type === "image"
            ? { type: "inputImage", imageUrl: `data:${item.mimeType};base64,${item.data}` }
            : { type: "inputText", text: item.type === "text" ? item.text : JSON.stringify(item) }), success: true };
        } catch (error) { return { errorMessage: sanitizeAssistantToolDetails(String(error)) }; }
      }
      if (method === "item/tool/requestUserInput") {
        const questions = Array.isArray(params.questions) ? params.questions.map(object) : [];
        const fields: SceneAssistantInteractionField[] = questions.map(question => ({
          id: String(question.id), label: String(question.question), required: true,
          type: Array.isArray(question.options) && question.options.length ? "select" : "textarea",
          ...(Array.isArray(question.options) ? { options: question.options.map(option => ({ label: String(object(option).label), value: String(object(option).label) })) } : {})
        }));
        const response = await options.interact({ type: "form", title: "Codex 需要补充信息", fields });
        return { answers: Object.fromEntries(questions.map(question => {
          return [String(question.id), { answers: response.action === "submit" ? interactionAnswers(response.values, String(question.id)) : [] }];
        })) };
      }
      if (method === "item/commandExecution/requestApproval" || method === "item/fileChange/requestApproval") {
        const response = await options.interact({ type: "confirm", title: "Codex 请求执行授权",
          description: sanitizeAssistantToolDetails({ reason: params.reason, command: params.command, changes: params.changes, cwd: params.cwd }),
          confirmLabel: "允许本次", cancelLabel: "拒绝" });
        return { decision: response.action === "submit" ? "accept" : "decline" };
      }
      throw new Error(`当前版本不支持此 Codex 交互：${method}`);
    }
  });
  const cancel = (): void => {
    if (threadId && turnId) rpc.send({ method: "turn/interrupt", id: "cancel", params: { threadId, turnId } });
    const error = new Error("执行已停止。"); reject(error); rpc.close(error);
  };
  options.signal.addEventListener("abort", cancel, { once: true });
  try {
    options.signal.throwIfAborted();
    await rpc.request("initialize", { clientInfo: { name: "iterlay", title: "Iterlay", version: "0.1.71" }, capabilities: { experimentalApi: true } });
    rpc.send({ method: "initialized", params: {} });
    options.onActivity?.("正在准备 Agent 会话…");
    const normal = options.request.assistantMode === "normal";
    const model = options.request.agentModel;
    const common = { ...(model ? { model } : {}), cwd: options.cwd, approvalPolicy: "on-request", sandbox: "workspace-write",
      ...(normal ? {} : { developerInstructions: adeInstructions(options.request) }) };
    const started = object(await rpc.request(options.sessionId ? "thread/resume" : "thread/start", options.sessionId
      ? { ...common, threadId: options.sessionId }
      : { ...common, ...(normal ? {} : { dynamicTools: options.tools.map(tool => ({ type: "function", name: tool.name, description: tool.description, inputSchema: tool.parameters })) }) }));
    threadId = String(object(started.thread).id ?? "");
    if (!threadId) throw new Error("Codex 未返回会话 ID。");
    await options.onSession(threadId);
    options.signal.throwIfAborted();
    options.onActivity?.("正在等待 Agent 回复…");
    const turn = object(await rpc.request("turn/start", { threadId, ...(model ? { model } : {}), input: [
      { type: "text", text: adePrompt(options.request, !options.sessionId) },
      ...options.request.referenceImages.map(image => ({ type: "image", url: `data:${image.mimeType};base64,${image.dataBase64}` }))
    ] }));
    turnId = String(object(turn.turn).id ?? "");
    return await completed;
  } finally { options.signal.removeEventListener("abort", cancel); rpc.close(); }
}
