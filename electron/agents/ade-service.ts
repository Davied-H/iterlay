import { readFile, mkdir } from "node:fs/promises";
import path from "node:path";
import type { CreationAgentStatus, ExternalCreationAgentId } from "../../shared/creation-agent.js";
import type { CollaborateSceneRequest, CollaborateSceneResult } from "../../shared/types.js";
import { getAgentIntegrationStatus } from "../agent-integration.js";
import { MutationQueue, writeJsonAtomic } from "../storage/atomic-json.js";
import { listCodexModels } from "./ade-models.js";
import { runCodex } from "./ade-codex.js";
import { runClaude } from "./ade-claude.js";
import type { AdeRunOptions } from "./ade-types.js";
import { stripNormalContext, type AssistantMode } from "../../shared/assistant-mode.js";

interface Binding { agent: ExternalCreationAgentId; sessionId: string; mode?: AssistantMode }
type Driver = (options: AdeRunOptions) => Promise<string>;

export class AdeService {
  private readonly active = new Map<string, AbortController>();
  private readonly mutations = new MutationQueue();
  private readonly file: string;

  constructor(private readonly userDataPath: string, private readonly home: string,
    private readonly drivers: Record<ExternalCreationAgentId, Driver> = { codex: runCodex, "claude-code": runClaude },
    private readonly detect = getAgentIntegrationStatus) {
    this.file = path.join(userDataPath, "workspace", "ade-sessions.json");
  }

  async status(): Promise<CreationAgentStatus[]> {
    const status = await this.detect(this.home);
    return [{ id: "pi", available: true }, ...(["codex", "claude-code"] as const).map(id => ({
      id, available: Boolean(status.clients.find(client => client.id === id)?.executablePath)
    }))];
  }

  async models(agent: ExternalCreationAgentId) {
    if (agent !== "codex" && agent !== "claude-code") throw new Error("Agent 无效。");
    const detected = await this.detect(this.home);
    const executable = detected.clients.find(client => client.id === agent)?.executablePath;
    if (!executable) throw new Error("未找到 Agent CLI，请先安装并登录。");
    // Claude CLI does not expose a standalone model catalog in this adapter yet.
    if (agent === "claude-code") return [];
    const cwd = path.join(this.userDataPath, "workspace", "ade-catalog");
    await mkdir(cwd, { recursive: true });
    return listCodexModels(executable, cwd);
  }

  private async bindings(): Promise<Record<string, Binding>> {
    try {
      const value: unknown = JSON.parse(await readFile(this.file, "utf8"));
      if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("ADE 会话记录损坏，请保留文件并检查。");
      return value as Record<string, Binding>;
    } catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return {}; throw error; }
  }

  async run(request: CollaborateSceneRequest, callbacks: Pick<AdeRunOptions, "signal" | "tools" | "onDelta" | "onTool" | "interact" | "onReasoningSummary" | "onActivity">): Promise<CollaborateSceneResult> {
    request = stripNormalContext(request);
    const agent = request.agentRuntime;
    if (agent !== "codex" && agent !== "claude-code") throw new Error("请选择外部 Agent。");
    const id = request.conversationId ?? "";
    if (!/^[a-f\d-]{8,64}$/iu.test(id)) throw new Error("外部 Agent 缺少有效的聊天 ID。");
    const generation = request.contextGeneration ?? 0;
    if (!Number.isSafeInteger(generation) || generation < 0 || generation > 1_000_000) throw new Error("助手上下文版本无效。");
    const mode = request.assistantMode ?? "creative";
    const key = generation === 0 && mode === "creative" ? id : `${id}:${mode}:${generation}`;
    if (this.active.has(id)) throw new Error("这个聊天已有 Agent 正在执行，请先停止或等待完成。");
    const controller = new AbortController();
    const cancel = (): void => controller.abort();
    callbacks.signal.addEventListener("abort", cancel, { once: true });
    this.active.set(id, controller);
    try {
      callbacks.signal.throwIfAborted();
      const detected = await this.detect(this.home);
      const executable = detected.clients.find(client => client.id === agent)?.executablePath;
      if (!executable) throw new Error(`未找到 ${agent === "codex" ? "Codex" : "Claude Code"} CLI，请先安装并完成登录，然后重新选择 Agent。`);
      await this.mutations.idle();
      const binding = (await this.bindings())[key];
      if (binding && (binding.agent !== agent || (binding.mode ?? "creative") !== mode || typeof binding.sessionId !== "string" || !binding.sessionId)) throw new Error("此聊天已绑定其他 Agent，请新建聊天后切换。");
      const cwd = path.join(this.userDataPath, "workspace", "ade", generation === 0 && mode === "creative" ? id : `${id}-${mode}-${generation}`);
      await mkdir(cwd, { recursive: true });
      controller.signal.throwIfAborted();
      const message = await this.drivers[agent]({ ...callbacks, tools: mode === "normal" ? [] : callbacks.tools,
        request, executable, cwd, sessionId: binding?.sessionId, signal: controller.signal,
        onSession: async sessionId => {
          if (!sessionId || sessionId.length > 256) throw new Error("Agent 返回的会话 ID 无效。");
          await this.mutations.run(async () => {
            const bindings = await this.bindings();
            bindings[key] = { agent, sessionId, ...(mode === "normal" || generation > 0 ? { mode } : {}) };
            await writeJsonAtomic(this.file, bindings);
          });
        }
      });
      controller.signal.throwIfAborted();
      return { message, fields: [], intent: "chat" };
    } finally { callbacks.signal.removeEventListener("abort", cancel); this.active.delete(id); }
  }

  dispose(): void { for (const controller of this.active.values()) controller.abort(); }
}
