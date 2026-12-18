import type { AssistantToolCall } from "../../shared/assistant-display.js";

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

/** Extract identity from the full receipt before logs are bounded/redacted. */
export function boardArtifactFromTool(name: string, args: unknown, result: unknown): AssistantToolCall["boardArtifact"] {
  if (!["create_canvas", "update_canvas", "create_board"].includes(name)) return;
  const content = record(result).content;
  if (!Array.isArray(content)) return;
  const text = content.map(record).find(item => item.type === "text" && typeof item.text === "string")?.text;
  if (typeof text !== "string") return;
  try {
    const value = record(JSON.parse(text));
    const boardId = name === "create_board" ? value.id : record(args).boardId;
    if (typeof boardId !== "string" || !boardId || typeof value.id !== "string" || !value.id) return;
    return { kind: name === "create_board" ? "project" : "canvas", boardId, ...(name === "create_board" ? {} : { nodeId: value.id }) };
  } catch { return; }
}
