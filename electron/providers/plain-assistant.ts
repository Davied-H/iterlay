import type { CollaborateSceneRequest, CollaborateSceneResult } from "../../shared/types.js";
import type { TextTransport } from "./text-assistant.js";

/** 普通对话只传用户主动发送的消息与附件，不构造 system/developer 指令或工具提示词。 */
export async function collaboratePlainStreamWith(
  transport: TextTransport, request: CollaborateSceneRequest, onDelta: (delta: string) => void,
  signal?: AbortSignal, onReasoningSummary?: (delta: string) => void
): Promise<CollaborateSceneResult> {
  signal?.throwIfAborted();
  const content = request.referenceImages.length ? [
    ...(request.instruction ? [{ type: "text", text: request.instruction }] : []),
    ...request.referenceImages.map(image => ({ type: "image_url", image_url: { url: `data:${image.mimeType};base64,${image.dataBase64}` } }))
  ] : request.instruction;
  const message = await transport.completeStream([
    ...(request.conversation ?? []).map(({ role, content }) => ({ role, content })),
    { role: "user", content }
  ], { maxTokens: 8192, onReasoningSummary }, onDelta, signal);
  signal?.throwIfAborted();
  return { message, fields: [], intent: "chat" };
}
