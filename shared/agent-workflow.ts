export interface AgentImageSource {
  nodeId: string;
  sourcePath: string;
  sourceVersionId: string;
  title?: string;
  width?: number;
  height?: number;
  previewUrl?: string;
  link?: string;
}

export interface AgentSelectionInput { boardId: string | null; nodeIds: string[] }
export interface AgentContext {
  boardId: string | null;
  boardName?: string;
  selectedNodeIds: string[];
  images: AgentImageSource[];
  capturedAt: string;
}
export interface CreateAgentSessionInput {
  boardId: string;
  nodeIds?: string[];
  sources?: AgentImageSource[];
  instruction?: string;
  title?: string;
}
export interface AgentSessionTask {
  id: string;
  kind: "image" | "video";
  boardId: string;
  status: string;
  createdAt: string;
  jobId?: string;
  providerId?: string;
  model?: string;
  nodeIds: string[];
  paths: string[];
  originalPaths?: string[];
  exportedPaths?: string[];
  deliveryStatus?: string;
  error?: string;
  /** 后台重启后，旧的未结束状态需要重新查询，不能冒充实时进度。 */
  needsStatusCheck?: boolean;
}
export interface AgentCreativeSession {
  id: string;
  boardId: string;
  boardName: string;
  title: string;
  instruction: string;
  sources: AgentImageSource[];
  createdAt: string;
  updatedAt: string;
  tasks: AgentSessionTask[];
}
export interface AgentSessionTaskInput { sessionId: string; task: AgentSessionTask }
export interface AgentHandoffInput extends Partial<CreateAgentSessionInput> {
  agent?: "codex" | "claude-code";
  sessionId?: string;
  modificationRequestId?: string;
}
export interface AgentHandoffResult {
  sessionId: string;
  agent: string;
  delivery: "draft" | "terminal";
  contextPath: string;
}

export function agentBoardLink(boardId: string, nodeId?: string): string {
  return `iterlay://boards/${encodeURIComponent(boardId)}${nodeId ? `/nodes/${encodeURIComponent(nodeId)}` : ""}`;
}

export function generationOutcome(task: { status?: unknown; generationId?: unknown; videoGenerationId?: unknown; job?: unknown }, exported?: "succeeded" | "failed") {
  const job = (task.job ?? {}) as { delivery?: { status?: string }; id?: string };
  const generation = task.status === "completed" ? "succeeded" : String(task.status ?? "unknown");
  const delivery = job.delivery?.status ?? "not-requested";
  const status = generation !== "succeeded" ? generation : delivery === "failed" ? "needs-delivery" : exported === "failed" ? "needs-export" : "succeeded";
  const taskId = task.generationId ?? task.videoGenerationId;
  return {
    status, generation, delivery, export: exported ?? "not-requested",
    message: status === "needs-delivery" ? "图片已生成，原图已保留，交付待处理。"
      : status === "needs-export" ? "作品已生成，导出待处理。"
      : status === "succeeded" ? "作品已完成。" : generation === "running" ? "正在生成。" : "请先核对原任务状态。",
    ...(status === "needs-delivery" ? { nextAction: { command: "image deliver", args: ["--job", job.id], callsModel: false } }
      : status === "needs-export" ? { nextAction: { command: "tasks wait", args: [taskId, ...(task.videoGenerationId ? ["--kind", "video"] : [])], callsModel: false } } : {})
  };
}
