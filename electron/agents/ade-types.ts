import type { CollaborateSceneRequest, SceneAssistantInteraction } from "../../shared/types.js";
import type { AssistantToolCall } from "../../shared/assistant-display.js";
import type { AgentTool } from "./tool-runtime.js";
import { ASSISTANT_INTERACTION_SUPPLEMENT_PREFIX } from "../../shared/assistant.js";

export interface AdeRunOptions {
  executable: string;
  cwd: string;
  request: CollaborateSceneRequest;
  sessionId?: string;
  signal: AbortSignal;
  tools: AgentTool[];
  onSession: (id: string) => Promise<void>;
  onDelta: (delta: string) => void;
  onReasoningSummary?: (delta: string) => void;
  onActivity?: (label: string) => void;
  onTool: (tool: AssistantToolCall) => void;
  interact: (interaction: SceneAssistantInteraction) => Promise<{
    action: "submit" | "dismiss";
    values?: Record<string, string | string[]>;
  }>;
}

export function object(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

export function interactionAnswers(values: Record<string, string | string[]> | undefined, id: string): string[] {
  return [values?.[id], values?.[`${ASSISTANT_INTERACTION_SUPPLEMENT_PREFIX}${id}`]]
    .flatMap(value => Array.isArray(value) ? value : value ? [value] : []).filter(value => value.trim());
}

export function adeInstructions(request: CollaborateSceneRequest): string {
  if (request.assistantMode === "normal") return "";
  return [
    "你是 Iterlay 内的创作助手。通过用户当前选择的 Agent 完成创作，对话、工具执行与产物都展示在 Iterlay。",
    "使用提供的 Iterlay 工具读取、创建和修改画板；图片、视频必须通过真实媒体工具生成，不能伪造结果或用文字代替执行。",
    "网页或代码作品使用 create_canvas / update_canvas 保存到画板，不只写入本地文件。",
    "明确的创作要求授权对应操作；有歧义先提问。保留已有素材和版本，不自动删除或重复已提交的媒体任务。",
    "工具回执是产物和任务状态的依据。媒体任务未完成时只查询原任务，不重复提交。格式/尺寸调整优先使用本地交付。",
    "选择了画板时只修改该画板；未选择时可按需求创建画板。工具调用会保留用户当前视图，不强制打开新画板。",
    request.locale === "en-US" ? "Reply in English." : "使用简洁自然的中文回复。"
  ].join("\n");
}

export function adePrompt(request: CollaborateSceneRequest, fresh: boolean): string {
  if (request.assistantMode === "normal") return request.instruction;
  return [
    fresh && request.conversation?.length ? `此前对话（只作为上下文，不重新执行已完成操作）：\n${request.conversation.map(item => `${item.role}: ${item.content}`).join("\n")}` : "",
    `当前创作上下文：\n${JSON.stringify({ boardId: request.memoryQuery?.boardId, fields: request.currentFields,
      references: request.referenceImages.map(image => ({ name: image.name, path: image.imagePath, nodeId: image.sourceNodeId })) })}`,
    `本轮用户要求：\n${request.instruction}`
  ].filter(Boolean).join("\n\n");
}
