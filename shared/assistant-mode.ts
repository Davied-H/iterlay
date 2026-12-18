import type { CollaborateSceneRequest } from "./types.js";

export type AssistantMode = "creative" | "normal";

export function isAssistantMode(value: unknown): value is AssistantMode {
  return value === "creative" || value === "normal";
}

/** 普通模式即使收到旧前端残留的字段，也不让应用上下文进入执行层。 */
export function stripNormalContext(request: CollaborateSceneRequest): CollaborateSceneRequest {
  if (request.assistantMode !== "normal") return request;
  return {
    instruction: request.instruction, assistantMode: "normal", contextGeneration: request.contextGeneration,
    agentRuntime: request.agentRuntime, agentModel: request.agentModel, textProviderId: request.textProviderId, conversationId: request.conversationId,
    conversation: request.conversation, creationWorkflow: true, workflowMode: "generate", currentFields: [],
    referenceImages: request.referenceImages.map(({ name, mimeType, dataBase64 }) => ({ name, mimeType, dataBase64 })),
    recordInHistory: false
  };
}
