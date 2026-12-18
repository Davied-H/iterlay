import { CANVAS_CODE_LIMIT } from "../../shared/code-canvas.js";
import { deliveryBoardVersions, deliveryNodeIndex, normalizeImageDelivery } from "../../shared/image-output-delivery.js";
import { IMAGE_OUTPUT_FORMATS, imageOutputCapabilities, imageOutputCapabilityEvidence } from "../../shared/image-output.js";
import { imageProviderCapabilities } from "../../shared/provider-capabilities.js";
import { calculateSliceGrid, validateCropRect, MAX_SLICE_COUNT } from "../../shared/image-slicing.js";
import { parseInlineMediaDataUrl } from "../../shared/media-import.js";
import { imageDimensionsFromHeader } from "../media/image-metadata.js";
import type { ImageCropRect } from "../../shared/types.js";
import { createHash } from "node:crypto";
import { readFile, mkdir } from "node:fs/promises";
import path from "node:path";
import type {
  GenerateImageInput,
  GenerateResponse,
  GenerationJob,
  ReferenceImagePayload,
  VideoGenerationInput
} from "../../shared/types.js";
import { isBoardImageNode } from "../../shared/types.js";
import { writeJsonAtomic } from "../storage/atomic-json.js";
import { pendingVideoJobId } from "../../shared/video-generation-placeholder.js";
import { agentBoardLink, generationOutcome, type AgentCreativeSession } from "../../shared/agent-workflow.js";
import type { WorkspaceApi } from "./workbench-api.js";

export interface WorkbenchEvent { type: string; [key: string]: unknown }
export interface GenerationRecord {
  requestHash?: string; generationId: string; status: "running" | "succeeded" | "failed" | "cancelled" | "unknown"; boardId?: string;
  prompt?: string; createdAt: string; completedAt?: string; error?: string;
  job?: GenerationJob; images?: GenerateResponse["images"]; warnings?: string[];
  sessionId?: string; nodeIds?: string[]; model?: string; providerId?: string;
}
interface CommandDependencies {
  appLinks?: boolean;
  api: WorkspaceApi;
  emit: (event: WorkbenchEvent) => void;
  flush: () => Promise<void>;
  taskDirectory?: string;
}
function string(value: unknown, fallback = "", limit = 100_000): string {
  if (value === undefined) return fallback;
  if (typeof value !== "string" || value.length > limit) throw new Error(`工具文本参数必须是字符串，且不能超过 ${limit} 字符。`);
  return value;
}
function strings(value: unknown, max = 1000): string[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > max || value.some((v) => typeof v !== "string")) throw new Error("工具数组参数无效。");
  return value;
}
function number(value: unknown, fallback?: number): number {
  if (value === undefined && fallback !== undefined) return fallback;
  if (typeof value !== "number" || !Number.isFinite(value)) throw new Error("工具数值参数必须是有限数字。");
  return value;
}
function choice<T extends string>(value: unknown, values: readonly T[], fallback: T): T {
  if (value === undefined) return fallback;
  if (!values.includes(value as T)) throw new Error("工具选项参数无效。");
  return value as T;
}

/** Typed command dispatch; all mutations use the same service as UI IPC. */
export class WorkspaceCommands {
  private readonly referenceImports = new Map<string, Promise<unknown>>();
  private readonly videoStatuses = new Map<string, string>();
  private readonly tasks = new Map<string, GenerationRecord>();
  private readonly submissions = new Map<string, { hash: string; promise: Promise<GenerationRecord> }>();
  private defaultBoardResolution?: Promise<string>;
  private readonly backgroundTasks = new Set<Promise<void>>();
  private disposed = false;
  async dispose(): Promise<void> {
    this.disposed = true;
    while (this.backgroundTasks.size) await Promise.allSettled([...this.backgroundTasks]);
  }
  constructor(private readonly dependencies: CommandDependencies) {}
  async call(method: string, a: Record<string, unknown>): Promise<unknown> {
    const { api } = this.dependencies;
    const emit = (event: WorkbenchEvent) => this.dependencies.emit({ ...event,
      ...(["board-updated", "board-created"].includes(event.type)
        ? { preserveView: a.preserveView !== false }
        : a.preserveView === true ? { preserveView: true } : {}) });
    const boardId = string(a.boardId);
    const nodeId = string(a.nodeId);
    const mutate = async (action: () => Promise<unknown>, detail: Record<string, unknown> = {}) => {
      await this.dependencies.flush();
      const result = await action();
      emit({ type: "board-updated", boardId, ...detail });
      return result;
    };
    switch (method) {
      case "status": {
        const settings = await api.getSettings();
        return { protocolVersion: 1, imageDeliveryVersion: 1, exportOnlyDeliveryVersion: 1, agentWorkflowVersion: 1, activeProviderId: settings.activeProviderId, boardCount: (await api.listBoards()).length };
      }
      case "get_agent_context": {
        await this.dependencies.flush();
        return api.getAgentContext({ ...(boardId ? { boardId } : {}), ...(a.nodeIds ? { nodeIds: strings(a.nodeIds, 100) } : {}) });
      }
      case "create_agent_session": {
        await this.dependencies.flush();
        return api.createAgentSession({ boardId, nodeIds: strings(a.nodeIds, 100), instruction: string(a.instruction), title: string(a.title) });
      }
      case "list_agent_sessions": return api.listAgentSessions(boardId || undefined);
      case "get_agent_session": return api.getAgentSession(string(a.sessionId));
      case "record_agent_export": {
        const session = await api.getAgentSession(string(a.sessionId));
        const task = session.tasks.find(task => task.id === string(a.taskId));
        if (!task) throw new Error("导出任务不属于这次创作。");
        await api.recordAgentSessionTask({ sessionId: session.id, task: { ...task, exportedPaths: strings(a.exportedPaths, 100) } });
        return { recorded: true, sessionId: session.id };
      }
      case "configure_provider": return api.configureProvider(a);
      case "get_provider": {
        const settings = await api.getSettings();
        const provider = [...settings.providers, ...(settings.videoProviders ?? []), ...(settings.textProviders ?? []), ...(settings.audioProviders ?? [])].find((p) => p.id === string(a.providerId));
        if (!provider) throw new Error("Provider 不存在。");
        const fields = new Set(["id", "name", "type", "baseUrl", "model", "models", "voice", "speechEndpoint", "connectionProviderId", "authProviderId", "generationEndpoint", "referenceEndpoint", "apiMode", "imageControlMode", "supportsReferenceImages"]);
        return { ...Object.fromEntries(Object.entries(provider).filter(([key]) => fields.has(key))), authConfigured: Boolean(settings.providerKeyStatus?.[provider.id]) };
      }
      case "list_providers": {
        const settings = await api.getSettings();
        const kinds = a.kind ? [choice(a.kind, ["image", "video", "text", "audio"] as const, "image")] : ["image", "video", "text", "audio"];
        const safe = settings as typeof settings & { providerKeyStatus?: Record<string, boolean>; codexAuthStatusByProviderId?: Record<string, { connected?: boolean }> };
        return kinds.flatMap((kind) => {
          const providers = kind === "image" ? settings.providers : kind === "video" ? settings.videoProviders ?? [] : kind === "audio" ? settings.audioProviders ?? [] : settings.textProviders ?? [];
          const activeId = kind === "image" ? settings.activeProviderId : kind === "video" ? settings.activeVideoProviderId : kind === "audio" ? settings.activeAudioProviderId : settings.activeTextProviderId;
          return providers.filter((p) => p.type !== "official").map((p) => ({ id: p.id, name: p.name, kind, type: p.type, model: p.model, ...(kind === "image" ? { capabilities: imageProviderCapabilities(p as import("../../shared/types.js").ProviderConfig) } : {}), isDefault: p.id === activeId, authConfigured: Boolean(safe.providerKeyStatus?.[p.id] || safe.codexAuthStatusByProviderId?.[p.id]?.connected) }));
        });
      }
      case "list_models": {
        const settings = await api.getSettings();
        const provider = [...settings.providers, ...(settings.videoProviders ?? []), ...(settings.textProviders ?? []), ...(settings.audioProviders ?? [])].find((p) => p.id === string(a.providerId));
        if (!provider) throw new Error("Provider 不存在。");
        return { providerId: provider.id, defaultModel: provider.model, models: [...new Set([provider.model, ...("models" in provider && Array.isArray(provider.models) ? provider.models : [])])].filter(Boolean), source: "saved", ...("supportsReferenceImages" in provider ? { imageCapabilities: Object.fromEntries([provider.model, ...(provider.models ?? [])].map((model) => [model, { ...imageOutputCapabilities(provider, model), ...imageOutputCapabilityEvidence(provider, model) }])) } : {}) };
      }
      case "verify_image_output": {
        if (a.acknowledgeCharges !== true) throw new Error("格式验证会生成 1 张测试图片，请明确确认可能产生费用。");
        const settings = await api.getSettings();
        const provider = settings.providers.find((p) => p.id === string(a.providerId));
        if (!provider) throw new Error("Provider 不存在。");
        const model = typeof a.model === "string" && a.model.trim() ? a.model.trim() : provider.model;
        const outputFormat = choice(a.outputFormat, IMAGE_OUTPUT_FORMATS, "png");
        return api.testProvider({ ...provider, model }, undefined, { mode: "generation", outputFormat, acknowledgeCharges: true });
      }
      case "read_asset": return { dataUrl: await api.readAssetDataUrl(string(a.path)) };
      case "list_tasks": return api.listHistory();
      case "retry_image_delivery": {
        const jobId = string(a.jobId);
        const previous = (await api.listHistory()).find((job) => job.id === jobId);
        const result = await api.retryImageDelivery({ jobId, delivery: a.delivery as import("../../shared/types.js").ImageDeliveryOptions | undefined });
        let appliedToBoard = false;
        if (a.applyToBoard === true && result.job.delivery?.status === "succeeded" && result.job.boardId) {
          const updated: string[] = [];
          try {
            const board = await api.getBoard(result.job.boardId);
            for (const node of board?.nodes ?? []) {
              if (!isBoardImageNode(node) || node.jobId !== jobId) continue;
              const index = previous ? deliveryNodeIndex(previous, node) : -1;
              const image = result.images[index];
              if (!image || image.path === node.imagePath) continue;
              await api.appendBoardNodeVersions(result.job.boardId, node.id, [{ imagePath: image.path, jobId, width: result.job.outputMetadata?.[index]?.width, height: result.job.outputMetadata?.[index]?.height }]);
              updated.push(node.id);
            }
          } catch (error) { result.warnings = [...(result.warnings ?? []), `交付文件已保存，画板同步未完成：${error instanceof Error ? error.message : String(error)}`]; }
          appliedToBoard = updated.length > 0;
          if (!appliedToBoard) result.warnings = [...(result.warnings ?? []), "交付文件已保存，未找到可应用的画板节点。"];
          emit({ type: "board-updated", boardId: result.job.boardId, nodeIds: updated, preserveView: true });
        }
        const originalTask = result.job.input?.clientTaskId ? await this.generationStatus(result.job.input.clientTaskId) as GenerationRecord | null : null;
        return { ...result, generationId: originalTask?.generationId, sessionId: originalTask?.sessionId,
          links: this.resultLinks(result.job.boardId), appliedToBoard,
          outcome: generationOutcome({ status: "succeeded", job: result.job }) };
      }
      case "cancel_generation": return api.cancelImageGeneration(string(a.generationId));
      case "list_modification_requests": return api.listModificationRequests(boardId || undefined);
      case "get_modification_request": return api.getModificationRequest(string(a.requestId));
      case "claim_modification_request": return api.claimModificationRequest(string(a.requestId),string(a.owner));
      case "clarify_modification_request": return api.clarifyModificationRequest(string(a.requestId),string(a.instruction));
      case "finish_modification_request": {
        const request=await api.getModificationRequest(string(a.requestId));
        return mutate(()=>api.finishModificationRequest({id:request.id,claimToken:string(a.claimToken),resultJobId:string(a.resultJobId)||undefined,resultPaths:strings(a.resultPaths),error:string(a.error)||undefined}),{boardId:request.boardId});
      }
      case "create_canvas": case "update_canvas": {
        if (!boardId) throw new Error("请指定目标画板。");
        if (method === "update_canvas" && (!nodeId || typeof a.expectedCode !== "string")) throw new Error("修改 Canvas 前请读取当前代码。");
        return mutate(() => api.writeCanvasNode({ boardId, ...(method === "update_canvas" ? { nodeId, expectedCode: string(a.expectedCode, "", CANVAS_CODE_LIMIT) } : {}),
          framework: choice(a.framework, ["html", "react", "vue"] as const, "html"), code: string(a.code, "", CANVAS_CODE_LIMIT),
          ...(a.title === undefined ? {} : { title: string(a.title) }) }));
      }
      case "list_templates": return api.listTemplates();
      case "get_template": return api.getTemplate(string(a.templateId));
      case "create_template": case "update_template": {
        const allowed = ["name", "description", "prompt", "category", "mode", "useCase", "fields", "extractionScenario"];
        const input = Object.fromEntries(Object.entries(a).filter(([key]) => allowed.includes(key)));
        const result = method === "create_template" ? await api.createTemplate(input) : await api.updateTemplate(string(a.templateId), input, a.expectedPrompt === undefined ? undefined : string(a.expectedPrompt));
        emit({ type: "templates-updated" }); return result;
      }
      case "list_boards": return api.listBoards();
      case "resolve_generation_board": return { boardId: await this.resolveGenerationBoard(boardId, a.preserveView !== false) };
      case "get_active_board": {
        const state = await api.getBoardsState();
        return state.lastOpenedBoardId ? api.getBoard(state.lastOpenedBoardId) : null;
      }
      case "get_board": return api.getBoard(boardId);
      case "get_board_layout": {
        const board = await api.getBoard(boardId);
        if (!board) return null;
        const nodes = board.nodes.map((node) => ({
          id: node.id, x: node.x, y: node.y,
          width: Math.max(1, node.displayWidth ?? 264),
          height: "width" in node && node.width && node.height ? (node.displayWidth ?? 264) * node.height / node.width : node.displayHeight ?? 264
        }));
        const overlaps: string[][] = [];
        for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
          const x = nodes[i], y = nodes[j];
          if (x.x < y.x + y.width + 40 && x.x + x.width + 40 > y.x && x.y < y.y + y.height + 40 && x.y + x.height + 40 > y.y) overlaps.push([x.id, y.id]);
        }
        const x = nodes.length ? Math.min(...nodes.map((n) => n.x)) : 0;
        const y = nodes.length ? Math.min(...nodes.map((n) => n.y)) : 0;
        return { boardId, nodeCount: nodes.length, overlappingNodePairs: overlaps,
          bounds: nodes.length ? { x, y, width: Math.max(...nodes.map((n) => n.x + n.width)) - x, height: Math.max(...nodes.map((n) => n.y + n.height)) - y } : null };
      }
      case "open_board": case "focus_nodes": case "fit_board_view": {
        const board = await api.getBoard(boardId);
        if (!board) throw new Error("画板不存在或已移入回收站。");
        const nodeIds = method === "focus_nodes" ? [...new Set(strings(a.nodeIds))] : method === "fit_board_view" ? board.nodes.map((n) => n.id) : [];
        if (nodeIds.some((id) => !board.nodes.some((n) => n.id === id))) throw new Error("画板中不存在指定节点。");
        emit({ type: method === "open_board" ? "open-board" : method === "focus_nodes" ? "focus-nodes" : "fit-board-view", boardId, nodeIds });
        return { boardId, nodeIds, nodeCount: board.nodes.length, requested: true };
      }
      case "move_image": return mutate(() => api.moveBoardImage(boardId, nodeId, number(a.x), number(a.y)), { movedNodeId: nodeId, x: a.x, y: a.y });
      case "resize_image": return mutate(() => api.resizeBoardImage(boardId, nodeId, number(a.displayWidth)));
      case "arrange_images": return mutate(() => api.arrangeBoardImages(boardId, strings(a.nodeIds), choice(a.mode, ["horizontal", "vertical", "grid"], "grid"), a.gap === undefined ? undefined : number(a.gap)));
      case "duplicate_images": return mutate(() => api.duplicateBoardImages(boardId, strings(a.nodeIds), a.offset === undefined ? undefined : number(a.offset)));
      case "trash_images": return mutate(() => api.trashBoardImages(boardId, strings(a.nodeIds)));
      case "set_image_version": return mutate(() => api.setBoardImageVersion(boardId, nodeId, number(a.versionIndex)));
      case "restore_image": {
        const id = string(a.trashId);
        const record = (await api.listTrashedBoardImages()).find((r) => r.id === id);
        if (!record) throw new Error("回收站中不存在指定图片。");
        await this.dependencies.flush();
        const result = await api.restoreTrashedBoardImage(id);
        emit({ type: "board-updated", boardId: record.boardId });
        return result;
      }
      case "create_board": {
        const board = await api.createBoard(string(a.name, "未命名画板"));
        emit({ type: "board-created", boardId: board.id, name: board.name });
        return board;
      }
      case "list_assets": return api.listAssets(undefined, number(a.limit, 40));
      case "slice_image": return mutate(async () => {
        const board = await api.getBoard(boardId);
        if (!board) throw new Error("画板不存在。");
        const source = nodeId ? board.nodes.find((n) => n.id === nodeId && isBoardImageNode(n)) : undefined;
        if (nodeId && !source) throw new Error("源图片节点不存在。");
        const sourcePath = string(a.sourcePath) || (source && isBoardImageNode(source) ? source.imagePath : "");
        if (!sourcePath) throw new Error("缺少受管源图片路径或节点 ID。");
        if (source && isBoardImageNode(source) && sourcePath !== source.imagePath) throw new Error("源路径与节点不一致。");
        const dataUrl = await api.readAssetDataUrl(sourcePath);
        const size = imageDimensionsFromHeader(Buffer.from(dataUrl.slice(dataUrl.indexOf(",") + 1), "base64"));
        if (!size) throw new Error("无法读取源图片尺寸。");
        if (a.crops !== undefined && [a.rows, a.columns, a.margin, a.gap].some((v) => v !== undefined)) throw new Error("裁切区域与宫格参数不能同时使用。");
        let crops: ImageCropRect[];
        if (a.crops !== undefined) {
          if (!Array.isArray(a.crops) || !a.crops.length || a.crops.length > MAX_SLICE_COUNT) throw new Error("裁切区域数量无效。");
          crops = a.crops.map((value: unknown) => {
            if (!value || typeof value !== "object") throw new Error("裁切区域无效。");
            const rect = value as Record<string, unknown>;
            return { x: number(rect.x), y: number(rect.y), width: number(rect.width), height: number(rect.height) };
          });
        } else crops = calculateSliceGrid({ ...size, rows: number(a.rows), columns: number(a.columns), margin: number(a.margin, 0), gap: number(a.gap, 0) });
        crops.forEach((crop) => validateCropRect(crop, size.width, size.height));
        const images = await api.sliceImage({ sourcePath, crops });
        if (images.length !== crops.length) throw new Error("切图结果数量不完整。");
        const sourceNode = source ?? board.nodes.find((n) => isBoardImageNode(n) && n.imagePath === sourcePath);
        const nodeIds = images.map(() => crypto.randomUUID());
        await api.appendBoardNodes(boardId, images.map((image, index) => ({
          id: nodeIds[index], imagePath: image.path, width: image.width, height: image.height,
          jobId: "slice-" + nodeIds[index], source: "slice" as const,
          ...(sourceNode ? { derivation: { sourceNodeId: sourceNode.id, sourceImagePath: sourcePath, crop: crops[index] } } : {})
        })));
        return { boardId, sourcePath, nodeIds, images, crops };
      });
      case "export_assets": return api.saveAssetsAsZip(strings(a.paths));
      case "open_iterlay": return true;
      case "resolve_image_reference": {
        const digest = string(a.sha256);
        if (!boardId || !/^[a-f0-9]{64}$/u.test(digest)) throw new Error("请指定画板和有效的图片 SHA-256。");
        await this.dependencies.flush();
        return { path: await this.findBoardImageReference(boardId, digest) ?? null };
      }
      case "import_image": {
        const { dataUrl, dataBase64 } = parseInlineMediaDataUrl(a.dataUrl, "image");
        const reuse = a.reuseExisting === true && Boolean(boardId);
        const digest = reuse ? createHash("sha256").update(Buffer.from(dataBase64, "base64")).digest("hex") : "";
        const key = `${boardId}::${digest}`;
        const pending = reuse ? this.referenceImports.get(key) : undefined;
        if (pending) return pending;
        const promise = mutate(async () => {
          if (reuse) {
            const existing = await this.findBoardImageReference(boardId, digest);
            if (existing) return { path: existing };
          }
          const image = await api.importUploadedImage(dataUrl);
          if (boardId) await api.appendBoardNodes(boardId, [{ id: crypto.randomUUID(), imagePath: image.path, jobId: "import-" + crypto.randomUUID(), source: "upload" }]);
          return image;
        });
        if (reuse) this.referenceImports.set(key, promise);
        try { return await promise; }
        finally { if (reuse) this.referenceImports.delete(key); }
      }
      case "import_video": {
        const { mimeType, dataBase64 } = parseInlineMediaDataUrl(a.dataUrl, "video");
        return mutate(async () => {
          const bytes = Uint8Array.from(Buffer.from(dataBase64, "base64"));
          const video = await api.importVideo(bytes.buffer, mimeType);
          if (boardId) await api.appendBoardNodes(boardId, [{ id: crypto.randomUUID(), type: "video", videoPath: video.path, jobId: "import-" + crypto.randomUUID(), source: "upload", mimeType: video.mimeType }]);
          return video;
        });
      }
      case "generate_image": case "edit_image": return this.startGeneration(a, method === "edit_image");
      case "get_generation_status": return this.generationStatus(string(a.generationId));
      case "generate_video": {
        const targetBoardId = await this.resolveGenerationBoard(boardId, a.preserveView !== false);
        const session = await this.resolveAgentSession(a, targetBoardId, string(a.prompt), strings(a.referenceNodeIds, 4));
        const input: VideoGenerationInput = {
          agentSessionId: session?.id,
          mode: choice(a.mode, ["generate", "remix", "extend"] as const, "generate"),
          prompt: string(a.prompt), model: string(a.model), aspectRatio: string(a.aspectRatio, "16:9"),
          resolution: string(a.resolution, "720p"), durationSeconds: number(a.durationSeconds, 5),
          referenceImagePaths: strings(a.referenceImagePaths, 4), referenceVideoPaths: strings(a.referenceVideoPaths, 4),
          referenceAudioPaths: strings(a.referenceAudioPaths, 4), sourceVideoPath: string(a.sourceVideoPath) || undefined,
          firstFramePath: string(a.firstFramePath) || undefined, lastFramePath: string(a.lastFramePath) || undefined,
          generationNodeId: string(a.generationNodeId) || undefined, targetVideoNodeId: string(a.targetVideoNodeId) || undefined,
          generateAudio: a.generateAudio === true, watermark: a.watermark === true, providerId: string(a.providerId) || undefined, boardId: targetBoardId
        };
        if (a.sessionId && session?.sources.length && a.textOnly !== true && input.referenceImagePaths.length === 0 && !input.firstFramePath && !input.lastFramePath) {
          input.referenceImagePaths = session.sources.map(source => source.sourcePath);
        }
        await this.dependencies.flush();
        const referenceBoard = await api.getBoard(targetBoardId);
        const boardImages = referenceBoard?.nodes.filter(isBoardImageNode).filter((node) => node.imagePath) ?? [];
        // Older assistants omitted media arguments. Prefer the requested node, otherwise
        // the most recently added image; never send every unrelated image on a board.
        if (a.textOnly !== true && input.referenceImagePaths.length === 0 && !input.firstFramePath && !input.lastFramePath && input.mode === "generate") {
          const requested = strings(a.referenceNodeIds);
          const incoming = referenceBoard?.connections?.filter((connection) => connection.kind === "reference"
            && connection.target === input.generationNodeId) ?? [];
          const sources = requested.length
            ? boardImages.filter((node) => requested.includes(node.id))
            : nodeId ? boardImages.filter((node) => node.id === nodeId)
              : input.generationNodeId ? boardImages.filter((node) => incoming.some((connection) => connection.source === node.id))
                : boardImages.slice(-1);
          input.firstFramePath = sources.find((node) => incoming.some((connection) => connection.source === node.id
            && connection.targetHandle === "target-start-frame"))?.imagePath;
          input.lastFramePath = sources.find((node) => incoming.some((connection) => connection.source === node.id
            && connection.targetHandle === "target-end-frame"))?.imagePath;
          input.referenceImagePaths = sources.filter((node) => node.imagePath !== input.firstFramePath
            && node.imagePath !== input.lastFramePath).map((node) => node.imagePath);
        }
        // Tool submissions need the same durable canvas anchor as UI submissions.
        // Publish it before awaiting the provider so even a slow submit is visible.
        const createdNodeId = !input.generationNodeId ? crypto.randomUUID() : undefined;
        if (createdNodeId) {
          input.generationNodeId = createdNodeId;
          await this.dependencies.flush();
          await api.appendBoardNodes(targetBoardId, [{
            id: createdNodeId, type: "video-generation", title: "视频生成", displayWidth: 340,
            mode: input.mode, prompt: input.prompt, model: input.model, providerId: input.providerId,
            duration: input.durationSeconds, aspectRatio: input.aspectRatio, resolution: input.resolution,
            generateAudio: input.generateAudio, watermark: input.watermark,
            referenceVideoPaths: input.referenceVideoPaths, referenceAudioPaths: input.referenceAudioPaths,
            sourceVideoPath: input.sourceVideoPath, targetVideoNodeId: input.targetVideoNodeId, status: "submitting"
          }, {
            id: `video-output-${pendingVideoJobId(createdNodeId)}`, type: "video", videoPath: "",
            jobId: pendingVideoJobId(createdNodeId), source: "generated", generationNodeId: createdNodeId,
            aspectRatio: input.aspectRatio, status: "submitting"
          }]);
          const board = await api.getBoard(targetBoardId);
          if (board) {
            const sources = boardImages.filter((node) => input.referenceImagePaths.includes(node.imagePath)
              || node.imagePath === input.firstFramePath || node.imagePath === input.lastFramePath);
            const anchor = sources.at(-1);
            const x = anchor ? anchor.x + (anchor.displayWidth ?? 264) + 96 : undefined;
            let y = anchor?.y ?? 0;
            if (x !== undefined) {
              // Keep the chain near its source without covering an existing card.
              const obstacles = board.nodes.filter((node) => node.id !== createdNodeId
                && node.id !== `video-output-${pendingVideoJobId(createdNodeId)}`);
              while (obstacles.some((node) => node.x < x + 800 && node.x + (node.displayWidth ?? 340) > x
                && node.y < y + 640 && node.y + (node.displayHeight ?? 640) > y)) y += 680;
            }
            await api.saveBoard({ id: board.id,
              nodes: board.nodes.map((node) => x === undefined ? node : node.id === createdNodeId
                ? { ...node, x, y } : node.id === `video-output-${pendingVideoJobId(createdNodeId)}`
                  ? { ...node, x: x + 436, y } : node),
              connections: [...(board.connections ?? []), ...sources.flatMap((source) => {
                const handles = [
                  ...(source.imagePath === input.firstFramePath ? ["target-start-frame"] : []),
                  ...(source.imagePath === input.lastFramePath ? ["target-end-frame"] : []),
                  ...(input.referenceImagePaths.includes(source.imagePath) ? ["target-reference"] : [])
                ];
                return handles.map((targetHandle) => ({ id: crypto.randomUUID(), source: source.id,
                  target: createdNodeId, kind: "reference" as const, sourceHandle: "source-right", targetHandle }));
              })]
            });
          }
          emit({ type: "board-updated", boardId: targetBoardId,
            nodeIds: [`video-output-${pendingVideoJobId(createdNodeId)}`] });
        } else {
          emit({ type: "board-updated", boardId: targetBoardId, nodeIds: [input.generationNodeId] });
        }
        let job;
        try {
          // The renderer may have reloaded the anchor; drain its saves before the
          // service atomically installs the job's output placeholder.
          await this.dependencies.flush();
          job = await api.startVideoGeneration(input);
        } catch (error) {
          if (createdNodeId) {
            await this.dependencies.flush();
            const board = await api.getBoard(targetBoardId);
            if (board) await api.saveBoard({ id: board.id, nodes: board.nodes.map((node) =>
              (node.id === createdNodeId && node.type === "video-generation")
                || (node.type === "video" && node.generationNodeId === createdNodeId && !node.videoPath)
                ? { ...node, status: "failed" as const, error: error instanceof Error ? error.message : String(error) } : node) });
            emit({ type: "board-updated", boardId: targetBoardId, nodeIds: [createdNodeId] });
          }
          throw error;
        }
        this.videoStatuses.set(job.id, job.status);
        if (session) await api.recordAgentSessionTask({ sessionId: session.id, task: { id: job.id, kind: "video", boardId: targetBoardId,
          status: job.status, createdAt: job.createdAt, jobId: job.id, providerId: job.providerId ?? input.providerId, model: job.model || input.model,
          nodeIds: [], paths: job.outputVideoPath ? [job.outputVideoPath] : [] } });
        emit({ type: "board-updated", boardId: targetBoardId,
          nodeIds: [input.mode === "remix" && input.targetVideoNodeId ? input.targetVideoNodeId : `video-output-${job.id}`] });
        if (!["completed", "failed", "cancelled"].includes(job.status)) {
          this.watchVideoJob(job.id, a.preserveView === true);
        }
        return { videoGenerationId: job.id, status: job.status, boardId: targetBoardId, sessionId: session?.id, job,
          links: this.resultLinks(targetBoardId), outcome: generationOutcome({ status: job.status, job }) };
      }
      case "get_video_generation_status": {
        const job = await api.getVideoJob(string(a.videoGenerationId));
        if (!job) return null;
        let outputNodeId: string | undefined;
        let appended = false;
        if (job.status === "completed" && job.outputVideoPath && job.input.boardId) {
          const board = await api.getBoard(job.input.boardId);
          outputNodeId = board?.nodes.find((n) => n.type === "video" && n.videoPath === job.outputVideoPath)?.id;
          if (board && !outputNodeId && (job.input.mode ?? "generate") === "generate") {
            await this.dependencies.flush();
            outputNodeId = "video-" + job.id;
            await api.appendBoardNodes(board.id, [{ id: outputNodeId, type: "video", videoPath: job.outputVideoPath, posterPath: job.outputPosterPath,
              jobId: job.id, source: "generated", mimeType: job.mimeType, width: job.width, height: job.height, durationMs: job.durationMs }]);
            appended = true;
          }
        }
        if (job.input.boardId && (appended || this.videoStatuses.get(job.id) !== job.status)) {
          emit({ type: "board-updated", boardId: job.input.boardId,
            ...(outputNodeId ? { nodeIds: [outputNodeId] } : {}) });
        }
        this.videoStatuses.set(job.id, job.status);
        const sessionId = job.input.agentSessionId;
        if (sessionId && job.input.boardId) await api.recordAgentSessionTask({ sessionId, task: { id: job.id, kind: "video", boardId: job.input.boardId,
          status: job.status, createdAt: job.createdAt, jobId: job.id, providerId: job.providerId ?? job.input.providerId, model: job.model || job.input.model,
          nodeIds: outputNodeId ? [outputNodeId] : [], paths: job.outputVideoPath ? [job.outputVideoPath] : [], error: job.error } });
        return { videoGenerationId: job.id, status: job.status, boardId: job.input.boardId, sessionId, job,
          links: this.resultLinks(job.input.boardId, outputNodeId ? [outputNodeId] : []),
          outcome: generationOutcome({ status: job.status, job }),
          video: job.outputVideoPath ? { path: job.outputVideoPath, posterPath: job.outputPosterPath, mimeType: job.mimeType, width: job.width, height: job.height, durationMs: job.durationMs } : undefined };
      }
      case "stop_video_polling": return { ...await api.stopVideoPolling(string(a.videoGenerationId)), videoGenerationId: a.videoGenerationId, remoteCancelled: false, message: "仅停止本机轮询，远端任务不会被取消。" };
      default: throw new Error(`未知的 工作台 工具：${method}`);
    }
  }

  /** Canvas visibility must not depend on the assistant remembering to poll. */
  private watchVideoJob(id: string, preserveView: boolean): void {
    if (this.disposed) return;
    const timer = setTimeout(() => {
      if (this.disposed) return;
      const background = this.call("get_video_generation_status", { videoGenerationId: id, preserveView })
        .then((result) => {
          const status = (result as { status?: string } | null)?.status;
          if (status && !["completed", "failed", "cancelled"].includes(status)) this.watchVideoJob(id, preserveView);
        }).catch(() => { /* Explicit status queries and persisted task recovery remain available. */ });
      this.backgroundTasks.add(background);
      void background.finally(() => this.backgroundTasks.delete(background)).catch(() => undefined);
    }, 2_000);
    timer.unref();
  }

  /** Resolve once in the App so CLI and raw workspace calls share the same destination. */
  private async resolveGenerationBoard(explicitBoardId: string, preserveView = true): Promise<string> {
    const { api, emit } = this.dependencies;
    const configured = explicitBoardId || (await api.getSettings()).cliDefaultBoardId;
    if (configured) {
      if (!await api.getBoard(configured)) throw new Error(explicitBoardId
        ? "画板不存在或已移入回收站。"
        : "CLI 默认画板不存在或已移入回收站，请在设置 → Coding Agent 中重新选择，或使用 --board 指定画板。");
      return configured;
    }
    // Concurrent first-time submissions must not create multiple CLI boards.
    if (this.defaultBoardResolution) return this.defaultBoardResolution;
    const pending = (async () => {
      const existing = (await api.listBoards()).find((board) => board.name === "CLI 创作");
      if (existing) return existing.id;
      const board = await api.createBoard("CLI 创作");
      emit({ type: "board-created", boardId: board.id, name: board.name, ...(preserveView ? { preserveView: true } : {}) });
      return board.id;
    })();
    this.defaultBoardResolution = pending;
    try { return await pending; }
    finally { this.defaultBoardResolution = undefined; }
  }

  private async startGeneration(a: Record<string, unknown>, edit: boolean): Promise<GenerationRecord> {
    const requestId = a.requestId === undefined ? crypto.randomUUID() : string(a.requestId);
    if (!/^[a-zA-Z0-9-]{1,100}$/u.test(requestId)) throw new Error("请求 ID 无效。");
    const hash = createHash("sha256").update(JSON.stringify({ edit, args: Object.fromEntries(Object.entries(a).filter(([key]) => key !== "requestId").sort(([left], [right]) => left.localeCompare(right))) })).digest("hex");
    const pending = this.submissions.get(requestId);
    if (pending) { if (pending.hash !== hash) throw new Error("请求 ID 已用于不同参数。"); return pending.promise; }
    const promise = (async () => {
      let existing = this.tasks.get(requestId);
      if (!existing && this.dependencies.taskDirectory) {
        try { existing = JSON.parse(await readFile(path.join(this.dependencies.taskDirectory, requestId + ".json"), "utf8")) as GenerationRecord; }
        catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
      }
      if (existing) { if (existing.requestHash !== hash) throw new Error("请求 ID 已用于不同参数。"); return existing; }
      return this.performGeneration(a, edit, requestId, hash);
    })();
    this.submissions.set(requestId, { hash, promise });
    try { return await promise; } finally { this.submissions.delete(requestId); }
  }

  /** 只读取目标画板的现有素材，不上传文件或创建节点。 */
  private async findBoardImageReference(boardId: string, digest: string): Promise<string | undefined> {
    const { api } = this.dependencies;
    const board = await api.getBoard(boardId);
    if (!board) throw new Error("画板不存在或已移入回收站。");
    const paths = new Set(board.nodes.filter(isBoardImageNode).flatMap(node => [
      node.imagePath, node.original?.imagePath,
      ...(node.versions ?? []).flatMap(version => [version.imagePath, version.original?.imagePath])
    ]).filter((value): value is string => Boolean(value)));
    for (const candidate of paths) {
      try {
        const stored = await api.readAssetDataUrl(candidate);
        if (!stored.startsWith("data:")) continue;
        const bytes = Buffer.from(stored.slice(stored.indexOf(",") + 1), "base64");
        if (createHash("sha256").update(bytes).digest("hex") === digest) return candidate;
      } catch { /* 跳过已失效的历史素材。 */ }
    }
    return undefined;
  }

  private async performGeneration(a: Record<string, unknown>, edit: boolean, requestId: string, requestHash: string): Promise<GenerationRecord> {
    const { api } = this.dependencies;
    const emit = (event: WorkbenchEvent) => this.dependencies.emit({ ...event,
      ...(["board-updated", "board-created"].includes(event.type)
        ? { preserveView: a.preserveView !== false }
        : a.preserveView === true ? { preserveView: true } : {}) });
    const template = a.templateId === undefined ? undefined : await api.getTemplate(string(a.templateId));
    if (template && template.mode !== (edit ? "edit" : "generate")) throw new Error("模板创作模式与当前命令不匹配。");
    const boardId = await this.resolveGenerationBoard(string(a.boardId), a.preserveView !== false);
    const sourcePath = string(a.sourcePath);
    const prepared = a.modificationRequestId ? await api.prepareModificationRequest(string(a.modificationRequestId),string(a.claimToken)) : undefined;
    if (prepared && (!edit || prepared.boardId!==boardId || prepared.sourcePath!==sourcePath)) throw new Error("修改请求的画板或固定源版本与执行参数不一致。");
    const references = edit ? [sourcePath,...(prepared ? [prepared.maskPath,...prepared.referencePaths].filter((value):value is string=>Boolean(value)) : strings(a.referencePaths,3))] : strings(a.referencePaths,4);
    if (references.length>4) throw new Error("修改请求的源图、蒙版和参考图片合计最多4张。");
    const content = string(a.prompt,prepared?.instruction??"");
    const prompt = template ? `模板固定规则：\n${template.prompt}\n\n本次创作内容：\n${content}` : content;
    if (!prompt.trim() || !boardId || (edit && !sourcePath)) throw new Error("生成缺少画板、提示词或编辑目标。");
    const settings = await api.getSettings();
    const provider = settings.providers.find((p) => p.id === (a.providerId || settings.activeProviderId));
    if (!provider || provider.type === "official") throw new Error("请配置自有图片 Provider。");
    const board = await api.getBoard(boardId);
    if (!board) throw new Error("画板不存在或已移入回收站。");
    const target = edit ? board.nodes.filter(isBoardImageNode).find((n) => (!a.nodeId || n.id === string(a.nodeId)) && (n.imagePath === sourcePath || n.original?.imagePath === sourcePath || n.versions?.some((v) => v.imagePath === sourcePath || v.original?.imagePath === sourcePath))) : undefined;
    if (edit && !target) throw new Error("编辑目标不在指定画板中。");
    await this.dependencies.flush();
    this.prune();
    if (this.tasks.size >= 128) throw new Error("生成任务过多，请等待已提交任务完成。");
    const count = number(a.n, 1);
    if (!Number.isInteger(count) || count < 1 || count > 4) throw new Error("图片数量必须是 1 到 4 的整数。");
    const input: GenerateImageInput = {
      clientTaskId: requestId,
      sceneId: template?.id, useCase: template?.useCase,
      editSource: edit && target ? { nodeId: target.id, boardId, imagePath: sourcePath,
        jobId: target.versions?.find((version) => version.imagePath === sourcePath || version.original?.imagePath === sourcePath)?.jobId ?? target.jobId } : undefined,
      modificationRequestId: prepared?.id, idempotencyKey: prepared?.executionKey,
      workflowMode: edit ? "edit" : "generate", creationMode: "general", promptSpec: { primaryRequest: prompt },
      prompt, model: string(a.model, provider.model), size: string(a.size, "auto"),
      n: count, quality: choice(a.quality, ["auto", "low", "medium", "high"] as const, "high"),
      style: string(a.style, "natural"), background: choice(a.background, ["auto", "opaque", "transparent"] as const, "auto"),
      outputFormat: choice(a.outputFormat, IMAGE_OUTPUT_FORMATS, "png"),
      delivery: normalizeImageDelivery(a.delivery),
      frameCount: a.frameCount === undefined ? undefined : number(a.frameCount),
      frameDurationMs: a.frameDurationMs === undefined ? undefined : number(a.frameDurationMs),
      boardId, providerId: provider.id, referenceImages: []
    };
    const session = await this.resolveAgentSession(a, boardId, prompt, target ? [target.id] : [], target ? [{ nodeId: target.id,
      sourcePath, sourceVersionId: input.editSource?.jobId ?? target.jobId }] : undefined);
    const record: GenerationRecord = { requestHash, generationId: requestId, status: "running", boardId, prompt, createdAt: new Date().toISOString(),
      sessionId: session?.id, nodeIds: target ? [target.id] : [], model: input.model, providerId: provider.id };
    await this.remember(record);
    emit({ type: "generation-started", operationId: record.generationId, boardId, prompt, count: input.n, size: input.size, mode: input.workflowMode, sourcePath: edit ? sourcePath : undefined });
    let submittedToBackend = false;
    const background = (async () => {
      const referenceImages: ReferenceImagePayload[] = await Promise.all(references.map(async (file) => {
        const url = await api.readAssetDataUrl(file);
        const match = /^data:([^;]+);base64,(.+)$/u.exec(url);
        if (!match) throw new Error("参考图数据无效。");
        return { id: crypto.randomUUID(), name: path.basename(file), mimeType: match[1], dataBase64: match[2], role: edit && file===sourcePath ? "edit-target" : "reference" };
      }));
      submittedToBackend = true;
      const result = await api.generateImage({ ...input, referenceImages });
      await this.dependencies.flush();
      const resultNodeIds = target ? [target.id] : result.images.map(() => crypto.randomUUID());
      if (edit && target && !prepared) await api.appendBoardNodeVersions(boardId, target.id, result.images.flatMap((image, index) => deliveryBoardVersions(result.job, index) ?? [{ imagePath: image.path, jobId: result.job.id, width: result.job.outputMetadata?.[index]?.width ?? ("width" in target ? target.width : undefined), height: result.job.outputMetadata?.[index]?.height ?? ("height" in target ? target.height : undefined) }]));
      else if (!prepared) await api.appendBoardNodes(boardId, result.images.map((image, index) => { const versions = deliveryBoardVersions(result.job, index); return { id: resultNodeIds[index], imagePath: image.path, jobId: result.job.id, source: "generated", ...(versions ? { original: versions.at(-1)?.original, versions, activeVersion: versions.length - 1 } : {}) }; }));
      await this.remember({ ...record, status: "succeeded", completedAt: new Date().toISOString(), job: result.job,
        model: result.job.input?.model ?? record.model, providerId: result.job.providerId ?? record.providerId,
        nodeIds: resultNodeIds, images: result.images.map((image) => ({ ...image, dataUrl: "" })), warnings: result.warnings });
      emit({ type: "board-updated", boardId, operationId: record.generationId });
      emit({ type: "generation-finished", boardId, operationId: record.generationId, count: result.images.length, mode: input.workflowMode, sourcePath: edit ? sourcePath : undefined });
    })().catch(async (error) => {
      const message = error instanceof Error ? error.message : String(error);
      const cancelled = error instanceof Error && error.name === "GenerationCancelledError" || message.includes("已取消排队任务");
      const status = cancelled ? "cancelled" : submittedToBackend ? "unknown" : "failed";
      await this.remember({ ...record, status, completedAt: new Date().toISOString(), error: message }).catch(() => undefined);
      emit({ type: "generation-finished", boardId, operationId: record.generationId, error: message, mode: input.workflowMode, sourcePath: edit ? sourcePath : undefined });
    });
    this.backgroundTasks.add(background);
    void background.finally(() => this.backgroundTasks.delete(background)).catch(() => undefined);
    return record;
  }

  private async generationStatus(id: string): Promise<unknown> {
    if (!/^[a-zA-Z0-9-]{1,100}$/u.test(id)) throw new Error("任务 ID 无效。");
    let task = this.tasks.get(id);
    if (!task && this.dependencies.taskDirectory) {
      try { task = JSON.parse(await readFile(path.join(this.dependencies.taskDirectory, id + ".json"), "utf8")) as GenerationRecord; }
      catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
    }
    if (task?.status === "succeeded" && task.job) {
      const latest = (await this.dependencies.api.listHistory()).find((job) => job.id === task!.job!.id);
      if (latest) task = { ...task, job: latest, warnings: latest.warnings, images: latest.outputImagePaths.map((file) => ({ path: file, dataUrl: "" })) };
    }
    if (task?.status === "running" && !this.tasks.has(id)) {
      task = { ...task, status: "unknown", error: "应用已重启，远端结果与费用状态待确认。请检查 Provider 和生成历史，勿直接重复提交。" };
      await this.remember(task);
    }
    if (task?.status === "unknown") {
      const historical = (await this.dependencies.api.listHistory()).find((job) => job.input.clientTaskId === id);
      if (historical && ["succeeded", "cancelled", "failed"].includes(historical.status)) {
        task = { ...task, status: historical.status as "succeeded" | "cancelled" | "failed", job: historical,
          error: historical.error, completedAt: historical.completedAt,
          images: historical.outputImagePaths.map((file) => ({ path: file, dataUrl: "" })) };
        await this.remember(task);
      }
    }
    if (!task) {
      const job = (await this.dependencies.api.listHistory()).find((j) => j.id === id);
      return job ? { generationId: job.id, status: job.status, job, images: job.outputImagePaths.map((file) => ({ path: file })) } : null;
    }
    const previewImageDataUrls: string[] = [];
    let remaining = 8 * 1024 * 1024;
    for (const image of task.images ?? []) {
      const data = await this.dependencies.api.readAssetDataUrl(image.path);
      if (data.length > remaining) break;
      remaining -= data.length;
      previewImageDataUrls.push(data);
    }
    return { ...task, previewImageDataUrls, links: this.resultLinks(task.boardId, task.nodeIds), outcome: generationOutcome(task) };
  }
  private resultLinks(boardId?: string, nodeIds: string[] = []) {
    return boardId && this.dependencies.appLinks !== false ? { board: agentBoardLink(boardId), nodes: nodeIds.map(nodeId => ({ nodeId, url: agentBoardLink(boardId, nodeId) })) } : undefined;
  }
  private async resolveAgentSession(a: Record<string, unknown>, boardId: string, prompt: string, nodeIds: string[], sources?: import("../../shared/agent-workflow.js").AgentImageSource[]): Promise<AgentCreativeSession | undefined> {
    const { api } = this.dependencies;
    if (a.sessionId) {
      const session = await api.getAgentSession(string(a.sessionId));
      if (!session || session.boardId !== boardId) throw new Error("创作记录属于另一画板，请保持原画板或创建新记录。");
      return session;
    }
    return api.createAgentSession({ boardId, nodeIds, sources, instruction: prompt, title: prompt.slice(0, 60) });
  }
  private async remember(record: GenerationRecord): Promise<void> {
    if (this.dependencies.taskDirectory) {
      await mkdir(this.dependencies.taskDirectory, { recursive: true });
      await writeJsonAtomic(path.join(this.dependencies.taskDirectory, record.generationId + ".json"), record);
    }
    this.tasks.set(record.generationId, record);
    if (record.sessionId && record.boardId) {
      try { await this.dependencies.api.recordAgentSessionTask({ sessionId: record.sessionId, task: {
        id: record.generationId, kind: "image", boardId: record.boardId, status: record.status, createdAt: record.createdAt,
        jobId: record.job?.id, providerId: record.providerId, model: record.model, nodeIds: record.nodeIds ?? [],
        paths: record.images?.map(image => image.path) ?? [], originalPaths: record.job?.originalImagePaths,
        deliveryStatus: record.job?.delivery?.status, error: record.error
      } }); }
      catch {
        record.warnings = [...(record.warnings ?? []), "创作记录暂未同步；请保留任务编号并查询原任务。"];
        if (this.dependencies.taskDirectory) await writeJsonAtomic(path.join(this.dependencies.taskDirectory, record.generationId + ".json"), record);
      }
    }
  }
  private prune(): void {
    for (const [id, task] of this.tasks) {
      if (task.status !== "running" && (this.tasks.size >= 128 || Date.now() - Date.parse(task.completedAt ?? task.createdAt) > 15 * 60_000)) this.tasks.delete(id);
    }
  }
}
