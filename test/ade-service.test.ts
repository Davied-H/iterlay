import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AdeService } from "../electron/agents/ade-service.js";
import type { AdeRunOptions } from "../electron/agents/ade-types.js";
import type { CollaborateSceneRequest } from "../shared/types.js";
import type { AgentIntegrationStatus } from "../electron/agent-integration.js";

const directories: string[] = [];
afterEach(async () => { await Promise.all(directories.splice(0).map(directory => rm(directory, { recursive: true, force: true }))); });

async function harness(driver = vi.fn(async (options: AdeRunOptions) => { await options.onSession("external-session"); return "已完成"; })) {
  const directory = await mkdtemp(path.join(os.tmpdir(), "iterlay-ade-service-")); directories.push(directory);
  const detect = vi.fn(async () => ({ clients: [{ id: "codex", executablePath: "/cli/codex" }, { id: "claude-code" }] } as AgentIntegrationStatus));
  const service = new AdeService(directory, directory, { codex: driver, "claude-code": driver }, detect);
  const request: CollaborateSceneRequest = { instruction: "制作海报", conversationId: crypto.randomUUID(), agentRuntime: "codex",
    creationWorkflow: true, currentFields: [], referenceImages: [], workflowMode: "generate" };
  const controller = new AbortController();
  const callbacks = { signal: controller.signal, tools: [], onDelta: vi.fn(), onTool: vi.fn(), interact: vi.fn() };
  return { directory, detect, service, request, callbacks, controller, driver };
}

describe("ADE 会话服务", () => {
  it("模式切换启用独立外部上下文和工作目录，不恢复创作提示词", async () => {
    const f = await harness(); await f.service.run(f.request, f.callbacks);
    const normal = { ...f.request, assistantMode: "normal" as const, contextGeneration: 1, currentFields: [{ label: "画板", value: "secret" }] };
    await f.service.run(normal, f.callbacks);
    const run = f.driver.mock.calls[1][0];
    expect(run.sessionId).toBeUndefined(); expect(run.tools).toEqual([]); expect(run.request.currentFields).toEqual([]);
    expect(run.cwd).not.toBe(f.driver.mock.calls[0][0].cwd);
    await f.service.run(normal, f.callbacks);
    expect(f.driver.mock.calls[2][0].sessionId).toBe("external-session");
    await f.service.run({ ...f.request, assistantMode: "creative", contextGeneration: 2 }, f.callbacks);
    expect(f.driver.mock.calls[3][0].sessionId).toBeUndefined();
  });
  it("只将可执行的 CLI 标记为可用", async () => {
    const f = await harness();
    expect(await f.service.status()).toEqual([{ id: "pi", available: true }, { id: "codex", available: true }, { id: "claude-code", available: false }]);
  });

  it("保存外部会话 ID，并在服务重建后恢复同一会话", async () => {
    const f = await harness();
    expect(await f.service.run(f.request, f.callbacks)).toEqual({ message: "已完成", fields: [], intent: "chat" });
    expect(f.driver.mock.calls[0][0].sessionId).toBeUndefined();
    const restored = new AdeService(f.directory, f.directory, { codex: f.driver, "claude-code": f.driver }, f.detect);
    await restored.run(f.request, f.callbacks);
    expect(f.driver.mock.calls[1][0].sessionId).toBe("external-session");
    expect(JSON.parse(await readFile(path.join(f.directory, "workspace/ade-sessions.json"), "utf8")))
      .toEqual({ [f.request.conversationId!]: { agent: "codex", sessionId: "external-session" } });
  });

  it("不同聊天不共享外部会话，也不把进程外路径作为工作区", async () => {
    const f = await harness();
    await f.service.run(f.request, f.callbacks);
    const second = { ...f.request, conversationId: crypto.randomUUID() };
    await f.service.run(second, f.callbacks);
    expect(f.driver.mock.calls[1][0].sessionId).toBeUndefined();
    expect(f.driver.mock.calls[0][0].cwd).not.toBe(f.driver.mock.calls[1][0].cwd);
    await expect(f.service.run({ ...f.request, conversationId: "../../user" }, f.callbacks)).rejects.toThrow("聊天 ID");
  });

  it("缺少 CLI 时明确失败，不降级调用 Pi 或其他 Agent", async () => {
    const f = await harness();
    await expect(f.service.run({ ...f.request, agentRuntime: "claude-code" }, f.callbacks)).rejects.toThrow("请先安装并完成登录");
    expect(f.driver).not.toHaveBeenCalled();
  });

  it("同一聊天不能同时运行两次，停止后释放执行锁", async () => {
    let started!: () => void;
    const ready = new Promise<void>(resolve => { started = resolve; });
    const driver = vi.fn((options: AdeRunOptions) => new Promise<string>((_resolve, reject) => {
      started(); options.signal.addEventListener("abort", () => reject(new Error("已取消")), { once: true });
    }));
    const f = await harness(driver);
    const running = f.service.run(f.request, f.callbacks);
    const failed = expect(running).rejects.toThrow("已取消");
    await ready;
    await expect(f.service.run(f.request, f.callbacks)).rejects.toThrow("已有 Agent");
    f.service.dispose(); await failed;
    driver.mockImplementation(async () => "恢复执行");
    await expect(f.service.run(f.request, f.callbacks)).resolves.toMatchObject({ message: "恢复执行" });
  });

  it("恢复失败不会自动新建会话或重放已有操作", async () => {
    const f = await harness(); await f.service.run(f.request, f.callbacks);
    f.driver.mockRejectedValueOnce(new Error("外部会话已删除"));
    await expect(f.service.run(f.request, f.callbacks)).rejects.toThrow("外部会话已删除");
    expect(f.driver).toHaveBeenCalledTimes(2);
  });
});
