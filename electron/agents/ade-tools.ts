import { boardArtifactFromTool } from "./tool-artifact.js";
import { sanitizeAssistantToolDetails } from "../../shared/assistant-display.js";
import type { AdeRunOptions } from "./ade-types.js";
import { object } from "./ade-types.js";

export async function executeAdeTool(options: AdeRunOptions, id: string, name: string, args: unknown) {
  options.signal.throwIfAborted();
  if (options.request.assistantMode === "normal") throw new Error("普通模式未启用 Iterlay 创作工具。");
  const definition = options.tools.find(tool => tool.name === name);
  if (!definition) throw new Error(`未知的 Iterlay 工具：${name}`);
  options.onTool({ id, name, ...(options.request.agentRuntime === "claude-code" ? { server: "iterlay" } : {}), status: "running", input: sanitizeAssistantToolDetails(args) });
  try {
    const result = await definition.execute(id, object(args), options.signal);
    const boardArtifact = boardArtifactFromTool(name, args, result);
    options.onTool({ id, name, ...(options.request.agentRuntime === "claude-code" ? { server: "iterlay" } : {}), status: "completed", output: sanitizeAssistantToolDetails(result), ...(boardArtifact ? { boardArtifact } : {}) });
    return result;
  } catch (error) {
    options.onTool({ id, name, ...(options.request.agentRuntime === "claude-code" ? { server: "iterlay" } : {}), status: options.signal.aborted ? "cancelled" : "error", output: sanitizeAssistantToolDetails(String(error)) });
    throw error;
  }
}
