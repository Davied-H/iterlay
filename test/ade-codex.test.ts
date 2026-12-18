import { chmod, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { listCodexModels } from "../electron/agents/ade-models.js";
import { runCodex } from "../electron/agents/ade-codex.js";
import type { AdeRunOptions } from "../electron/agents/ade-types.js";
import { agentMediaTaskFromTool } from "../src/lib/creation-workspace.js";

const directories: string[] = [];
afterEach(async () => { await Promise.all(directories.splice(0).map(directory => rm(directory, { recursive: true, force: true }))); });

async function fixture(instruction = "生成") {
  const directory = await mkdtemp(path.join(os.tmpdir(), "iterlay-ade-codex-")); directories.push(directory);
  const script = path.join(directory, "server.cjs");
  await writeFile(script, `const { createInterface } = require('node:readline');
const { appendFileSync } = require('node:fs');
const path = require('node:path');
const send = value => process.stdout.write(JSON.stringify(value)+'\\n');
const reply = (id,result) => send({id,result});
let mode='';
const done = () => {send({method:'item/agentMessage/delta',params:{delta:'已完成'}});send({method:'turn/completed',params:{turn:{id:'turn-1',status:'completed'}}});};
createInterface({input:process.stdin}).on('line', line => {
 const m=JSON.parse(line); appendFileSync(path.join(__dirname,'requests.jsonl'),JSON.stringify(m)+'\\n');
 if(m.method==='initialize') return reply(m.id,{});
 if(m.method==='model/list') return reply(m.id,m.params.cursor ? {data:[{model:'configured-b',displayName:'Configured B'}],nextCursor:null} : {data:[{model:'configured-a',displayName:'Configured A',isDefault:true},{model:'hidden',hidden:true}],nextCursor:'page-2'});
 if(m.method==='thread/start'||m.method==='thread/resume') return reply(m.id,{thread:{id:m.params.threadId||'thread-1'}});
 if(m.method==='turn/start') {
   send({method:'item/reasoning/summaryTextDelta',params:{delta:'公开的思考摘要',threadId:'thread-1'}});
   mode=m.params.input[0].text; reply(m.id,{turn:{id:'turn-1'}});
   send({method:'item/agentMessage/delta',params:{threadId:'other-thread',delta:'其他聊天的内容'}});
   send({method:'turn/completed',params:{threadId:'other-thread',turn:{status:'completed'}}});
   if(mode.includes('进程退出')) return process.exit(2);
   if(mode.includes('运行失败')) return send({method:'turn/completed',params:{turn:{status:'failed',error:{message:'fixture失败'}}}});
   return send({id:101,method:'item/commandExecution/requestApproval',params:{command:'echo fixture',cwd:__dirname}});
 }
 if(m.id===101) {
   if(m.result?.decision!=='accept') return done();
   return send({id:102,method:'item/tool/call',params:{callId:'call-1',tool:'generate_image',arguments:{boardId:'board-1',prompt:'海报'}}});
 }
 if(m.id===102) done();
});`);
  const executable = path.join(directory, process.platform === "win32" ? "codex.cmd" : "codex");
  await writeFile(executable, process.platform === "win32"
    ? `@echo off\r\n"${process.execPath}" "${script}" %*\r\n`
    : `#!/bin/sh\nexec '${process.execPath.replace(/'/g, "'\\''")}' '${script.replace(/'/g, "'\\''")}' "$@"\n`);
  await chmod(executable, 0o755);
  const controller = new AbortController();
  const execute = vi.fn(async () => ({ content: [{ type: "text" as const, text: JSON.stringify({ generationId: "job-1", boardId: "board-1" }) }], details: {} }));
  const options: AdeRunOptions = {
    executable, cwd: directory, signal: controller.signal,
    request: { instruction, currentFields: [], referenceImages: [], workflowMode: "generate", creationWorkflow: true },
    tools: [{ name: "generate_image", label: "生成", description: "生成图片", parameters: { type: "object", properties: {} } as AdeRunOptions["tools"][number]["parameters"], execute }],
    onSession: vi.fn(async () => undefined), onDelta: vi.fn(), onTool: vi.fn(), interact: vi.fn(async () => ({ action: "submit" as const }))
  };
  const requests = async () => (await readFile(path.join(directory, "requests.jsonl"), "utf8")).trim().split("\n").map(line => JSON.parse(line));
  return { options, controller, execute, requests };
}

describe("Codex App Server 驱动", () => {
  it("reads configured model pages without starting a thread or turn", async () => {
    const f = await fixture();
    expect(await listCodexModels(f.options.executable, f.options.cwd)).toEqual([
      { id: "configured-a", label: "Configured A", isDefault: true }, { id: "configured-b", label: "Configured B", isDefault: false }
    ]);
    const requests = await f.requests();
    expect(requests.filter(item => item.method === "model/list")).toHaveLength(2);
    expect(requests.some(item => /^(thread|turn)\//u.test(item.method))).toBe(false);
  });
  it.each([undefined, "restored-thread"])("passes a selected model on thread start/resume and turn start (%s)", async sessionId => {
    const f = await fixture("hello");
    f.options.request.assistantMode = "normal";
    f.options.request.agentModel = "configured-a";
    f.options.sessionId = sessionId;
    f.options.onReasoningSummary = vi.fn();
    await runCodex(f.options);
    const requests = await f.requests();
    expect(requests.find(item => item.method === (sessionId ? "thread/resume" : "thread/start")).params.model).toBe("configured-a");
    expect(requests.find(item => item.method === "turn/start").params.model).toBe("configured-a");
    if (!sessionId) expect(f.options.onReasoningSummary).toHaveBeenCalledWith("公开的思考摘要");
  });
  it("普通模式不传 developerInstructions、创作字段或 Iterlay 工具", async () => {
    const f = await fixture("hello");
    f.options.request.assistantMode = "normal";
    f.options.request.currentFields = [{ label: "画板", value: "secret" }];
    await runCodex(f.options);
    const requests = await f.requests();
    const start = requests.find(item => item.method === "thread/start").params;
    expect(start).not.toHaveProperty("developerInstructions"); expect(start).not.toHaveProperty("dynamicTools");
    expect(requests.find(item => item.method === "turn/start").params.input).toEqual([{ type: "text", text: "hello" }]);
    expect(f.execute).not.toHaveBeenCalled();
  });
  it("通过真实 stdio 握手、流式回复、授权和宿主工具回执完成一次执行", async () => {
    const f = await fixture();
    await expect(runCodex(f.options)).resolves.toBe("已完成");
    expect(f.options.onDelta).toHaveBeenCalledWith("已完成");
    expect(f.options.onSession).toHaveBeenCalledWith("thread-1");
    expect(f.execute).toHaveBeenCalledOnce();
    const tool = vi.mocked(f.options.onTool).mock.calls.at(-1)![0];
    expect(agentMediaTaskFromTool(tool)).toMatchObject({ id: "job-1", boardId: "board-1", kind: "image" });
    const requests = await f.requests();
    expect(requests.find(item => item.method === "thread/start").params).toMatchObject({ approvalPolicy: "on-request", sandbox: "workspace-write",
      dynamicTools: [expect.objectContaining({ name: "generate_image", type: "function" })] });
  });

  it("恢复指定会话，不新建 thread，也不重放旧对话", async () => {
    const f = await fixture(); f.options.sessionId = "existing-thread";
    f.options.request.conversation = [{ role: "user", content: "这是一条旧要求" }];
    await runCodex(f.options);
    const requests = await f.requests();
    expect(requests.some(item => item.method === "thread/start")).toBe(false);
    expect(requests.find(item => item.method === "thread/resume").params.threadId).toBe("existing-thread");
    expect(requests.find(item => item.method === "turn/start").params.input[0].text).not.toContain("这是一条旧要求");
  });

  it("拒绝授权时不执行后续业务工具", async () => {
    const f = await fixture(); vi.mocked(f.options.interact).mockResolvedValue({ action: "dismiss" });
    await runCodex(f.options); expect(f.execute).not.toHaveBeenCalled();
    expect((await f.requests()).find(item => item.id === 101 && item.result).result.decision).toBe("decline");
  });

  it("等待授权时可停止，不留下挂起执行", async () => {
    const f = await fixture(); let waiting!: () => void;
    const ready = new Promise<void>(resolve => { waiting = resolve; });
    vi.mocked(f.options.interact).mockImplementation(() => { waiting(); return new Promise(() => undefined); });
    const running = runCodex(f.options); const rejected = expect(running).rejects.toThrow("已停止");
    await ready; f.controller.abort(); await rejected; expect(f.execute).not.toHaveBeenCalled();
  });

  it.each(["运行失败", "进程退出"])("%s 时明确失败，不自动重试", async instruction => {
    const f = await fixture(instruction);
    await expect(runCodex(f.options)).rejects.toThrow();
    expect((await f.requests()).filter(item => item.method === "turn/start")).toHaveLength(1);
  });
});
