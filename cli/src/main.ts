#!/usr/bin/env node
import { readFile, writeFile, mkdir, stat } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import os from "node:os";
import { createHash, randomUUID } from "node:crypto";
import { checkIcon } from "./project-library.js";
import { projectCommand } from "./project.js";
import { runAdd, runRemove } from "./commands.js";
import { defaultUserDataPath, standaloneUserDataPath, resolveIterlayApp } from "./paths.js";
import { connect } from "./runtime.js";
import { listWorkspaceTools } from "../../electron/workspace-tools.js";
import { assertInlineMediaByteLength } from "../../shared/media-import.js";
import { generationOutcome } from "../../shared/agent-workflow.js";
import type { CodingAgentId } from "../../shared/agent-integration.js";

const HELP = `Iterlay CLI — 图片、视频与画板；支持 App 和独立 Node 运行时

iterlay project detect                 本地检测配色、字体和素材目录
iterlay project recommend --query <需求>  匹配项目模板和历史素材
iterlay preview --run <批次>            创建本地候选选择页
iterlay approve --run <批次> --input <清单.json>  一次应用完整选择
iterlay project init [--out src/assets]  初始化项目素材配置
iterlay project template-save --input rule.json   保存项目模板新版本
iterlay project templates [--name <名称>]          列出项目模板与版本
iterlay project template-extract --run <批次> --id <素材> --name <名称> [--prompt <规则>]
iterlay project assets [--query <关键词>] [--category <分类>] [--archived]
iterlay project label --run <批次> --id <素材> [--category <分类>] [--tags <逗号分隔>]
iterlay project archive|restore --run <批次> --id <素材>
iterlay icon check --input <图标.svg>             离线检查 SVG 图标
iterlay plan --input task.json           离线检查并保存素材计划
iterlay run --plan <planPath>            执行或继续计划，生成可能计费
iterlay approve --run <批次> --id <素材> --candidate <序号>  选定交付版本
iterlay redo --run <批次> --id <素材> [--prompt <附加要求>]  追加一次生成，可能计费
iterlay pack export --run <批次> --out <新目录>  打包成品和清单
iterlay pack import --input <目录>  导入当前项目
iterlay icon set --names search,home,settings [--size 24] [--stroke-width 2] [--color currentColor]
iterlay inspect --run <runId>            离线查看结果与校验状态
iterlay export --run <runId> [--out <dir>]  导出已校验的整批素材
iterlay status                         工作区状态
iterlay agent context                  当前画板选择及固定源版本
iterlay agent sessions [--board <id>]   持久创作记录
iterlay agent show <id>                读取创作记录与结果，使用 --session <id> 继续生成
iterlay agent start --board <id> [--node <id>] [--prompt <text>]  创建创作记录（不生成）
iterlay providers list [--kind image]   已保存的模型服务（不包含密钥）
iterlay providers show <id>             查看配置（不包含密钥）
iterlay providers set --kind image|video|audio --provider <id> --model <id> [配置选项]
iterlay providers default|remove <id> --kind image|video|audio
iterlay models list --provider <id>     服务已保存的模型
iterlay models set --kind image|video|audio --provider <id> --model <id> [--saved-model <id>]
配置：--type --name --base-url --voice --speech-endpoint --connection-provider
      --saved-model <id>（可重复） --default --api-key-env <变量名> | --api-key-stdin
      --clear-api-key 清除密钥；省略密钥参数则保留原凭证。audio 为独立 TTS 配置。
iterlay image generate --prompt <text> [--reference <file>] [--out <file>]
iterlay image deliver --job <id> [--delivery-format jpeg] [--delivery-size 1200x2000] [--fit scale|cover|contain] [--out <file>]
iterlay image slice --path <managed-path> --rows 3 --columns 4 [--out <directory>]
iterlay image edit --input <file> --prompt <text> [--out <file>]
iterlay video generate --prompt <text> [--board <id>]
iterlay tasks list|get|wait|cancel [task-id] [--kind video] [--out <file>]
iterlay boards list|active|create|show|open [id] [--name <name>]
iterlay assets list|import|export [--input <file>] [--path <managed-path>] [--out <file>]
iterlay templates list|show [id]       查询可复用模板
iterlay templates create --name <name> --prompt <rules>
iterlay templates update <id> --prompt <rules>
模板字段：--description --category --mode --use-case；--input <JSON文件>
图片生成/编辑：--template <id> --prompt <本次内容>
iterlay tools list                      完整操作目录及 JSON schema
iterlay guard descriptor                离线输出 Guard 命令描述（不会安装或启用 Guard）
iterlay call <operation> --input '<JSON>'  调用任意工作台操作
iterlay add [--agent <id>]              安装 CLI Skill，迁移旧集成
iterlay remove --agent <id>             移除 Skill

iterlay serve                          前台运行独立后台（供 systemd / Docker 托管）
iterlay server stop                    停止独立后台

通用选项：--json --async --provider <id> --model <id> --board <id>
--standalone --user-data-path <path> --app-path <path> --no-launch --timeout <seconds>
--session <id> 沿用创作画板与模型；--request-id <id> 图片提交去重
image deliver 默认只交付文件；--apply-to-board 才更新画板当前版本。
有 App 时默认连接 App；未安装时自动使用独立 Node 后台。--standalone 强制独立工作区。
--no-launch 仅连接已有服务。图片接口：--api-mode images|responses --generation-endpoint <path> --reference-endpoint <path>。
生成：--size auto --n 1 --quality high --background transparent
格式：--output-format png|jpeg|webp|svg|gif；GIF 使用 --size 512x512 --frames 9 --frame-duration-ms 200
本地交付：--delivery-format png|jpeg|webp --delivery-size WxH --fit scale|cover|contain --delivery-quality 1..100
ChatGPT OAuth 中转：providers set --kind image --provider <id> --image-control-mode automatic
未指定 --board 时使用设置中的 CLI 默认画板；未配置时使用「CLI 创作」。
默认等待任务完成；Ctrl+C 只结束等待。已有输出文件不会覆盖，除非 --overwrite。`;

type Flags = Record<string, string[]>;
function parse(argv: string[]): { words: string[]; flags: Flags } {
  const words: string[] = [], flags: Flags = {};
  const bools = new Set(["archived","json", "async", "no-launch", "overwrite", "help", "version", "default", "api-key-stdin", "clear-api-key", "standalone", "apply-to-board"]);
  const values = new Set(["candidate","names","stroke-width","color","id","query","tags","plan", "run", "template", "description", "category", "mode", "use-case", "expected-prompt", "agent", "home", "kind", "provider", "model", "prompt", "input", "out", "path", "board", "name", "size", "quality", "style", "background", "output-format", "frames", "frame-duration-ms", "n", "reference", "ratio", "duration", "resolution", "timeout", "request-id", "app-path", "user-data-path", "type", "base-url", "voice", "speech-endpoint", "connection-provider", "saved-model", "api-key-env", "rows", "columns", "margin", "gap", "crops", "node", "api-mode", "generation-endpoint", "reference-endpoint", "job", "delivery-format", "delivery-size", "delivery-quality", "fit", "image-control-mode", "session"]);
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith("--")) { words.push(arg); continue; }
    const key = arg.slice(2);
    if (bools.has(key)) { flags[key] = ["true"]; continue; }
    if (!values.has(key)) throw new Error(`未知参数 --${key}。`);
    const value = argv[++i];
    if (!value || value.startsWith("--")) throw new Error(`参数 --${key} 缺少值。`);
    (flags[key] ??= []).push(value);
  }
  return { words, flags };
}
function record(value: unknown): Record<string, unknown> { return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {}; }
const moduleDir = path.dirname(fileURLToPath(import.meta.url));
async function importFile(call: Awaited<ReturnType<typeof connect>>, file: string, boardId?: string, reuseExisting = false): Promise<string> {
  const mime: Record<string, string> = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif", ".mp4": "video/mp4", ".mov": "video/quicktime", ".webm": "video/webm" };
  const mimeType = mime[path.extname(file).toLowerCase()];
  if (!mimeType) throw new Error("不支持的素材文件格式。");
  const label = `素材「${path.basename(file)}」`;
  const info = await stat(file);
  if (!info.isFile()) throw new Error(`${label}不是普通文件。`);
  assertInlineMediaByteLength(info.size, label);
  const bytes = await readFile(file);
  // Recheck after reading in case the file changed since stat().
  assertInlineMediaByteLength(bytes.length, label);
  if (reuseExisting && boardId && mimeType.startsWith("image/")) {
    const existing = record(await call("resolve_image_reference", { boardId, sha256: createHash("sha256").update(bytes).digest("hex") }));
    if (typeof existing.path === "string") return existing.path;
  }
  const result = await call(mimeType.startsWith("video/") ? "import_video" : "import_image", { dataUrl: `data:${mimeType};base64,${bytes.toString("base64")}`, ...(boardId ? { boardId } : {}), ...(reuseExisting ? { reuseExisting: true } : {}) });
  if (typeof result === "string") return result;
  const r = record(result);
  const managed = r.path ?? r.videoPath ?? r.imagePath;
  if (typeof managed !== "string") throw new Error("素材导入未返回受管路径。");
  return managed;
}
async function exportFiles(call: Awaited<ReturnType<typeof connect>>, paths: string[], destination: string, overwrite: boolean): Promise<string[]> {
  if (!paths.length) throw new Error("没有可导出的素材。");
  const directory = paths.length > 1 || destination.endsWith(path.sep) || (await stat(destination).catch(() => null))?.isDirectory();
  const outputs: string[] = [];
  for (let i = 0; i < paths.length; i++) {
    const target = path.resolve(directory ? path.join(destination, `${i + 1}-${path.basename(paths[i])}`) : destination);
    const data = record(await call("read_asset", { path: paths[i] })).dataUrl;
    if (typeof data !== "string" || !/^data:[^;]+;base64,/u.test(data)) throw new Error("素材数据格式无效。");
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, Buffer.from(data.slice(data.indexOf(",") + 1), "base64"), { flag: overwrite ? "w" : "wx" });
    outputs.push(target);
  }
  return outputs;
}
async function main(): Promise<void> {
  const { words, flags } = parse(process.argv.slice(2));
  const get = (key: string) => flags[key]?.at(-1);
  if (flags.help || words[0] === "help" || (!words.length && !flags.version)) { process.stdout.write(HELP + "\n"); return; }
  if (flags.version || words[0] === "version") {
    const pkg = JSON.parse(await readFile(path.resolve(moduleDir, "../package.json"), "utf8")) as { version: string };
    process.stdout.write(pkg.version + "\n"); return;
  }
  const timeout = Number(get("timeout") ?? "600");
  if (!Number.isFinite(timeout) || timeout <= 0) throw new Error("--timeout 必须是正数。");
  if (flags.standalone && get("app-path")) throw new Error("--standalone 与 --app-path 不能同时使用。");
  const standalone = Boolean(flags.standalone) || words[0] === "serve" || (!get("app-path") && !await resolveIterlayApp());
  const userDataPath = get("user-data-path") ?? process.env.ITERLAY_USER_DATA_PATH ?? (standalone ? standaloneUserDataPath() : defaultUserDataPath());
  const [group, action, id] = words;
  const output = (data: unknown, error?: { code: string; message: string }) => { if (error) process.exitCode = 1; process.stdout.write(JSON.stringify(flags.json ? { schemaVersion: 1, ok: !error, data, ...(error ? { error } : {}) } : data, (key, value: unknown) => key === "previewImageDataUrls" ? undefined : value, 2) + "\n"); };
  if (group === "guard" && action === "descriptor") {
    output(JSON.parse(await readFile(path.resolve(moduleDir,"../guard/command.iterlay.json"),"utf8")));
    return;
  }
  if (group === "add" || group === "remove") {
    const agents = flags.agent as CodingAgentId[] | undefined;
    const supported = new Set(["codex", "claude-code", "workbuddy", "cursor", "windsurf", "cline", "roo-cline", "gemini-cli", "opencode"]);
    if (agents?.some((a) => !supported.has(a))) throw new Error("未知的 Coding Agent。");
    const options = { homeDir: get("home") ?? os.homedir(), userDataPath, agents: agents ?? null, bundledSkillPath: path.resolve(moduleDir, "../skills/iterlay-cli") };
    output(await (group === "add" ? runAdd(options) : runRemove(options))); return;
  }
  if (group === "tools" && action === "list") { output(listWorkspaceTools()); return; }
  if (group === "serve") {
    const { startNodeServer } = await import("./server.js");
    const server = await startNodeServer(userDataPath);
    const stop = () => { void server.close(); };
    process.once("SIGTERM", stop); process.once("SIGINT", stop);
    output({ runtime: "node", userDataPath: server.directory, listening: "127.0.0.1" });
    await server.closed;
    process.removeListener("SIGTERM", stop); process.removeListener("SIGINT", stop);
    return;
  }
  const deliveryOptions = () => {
    const value = { format: get("delivery-format"), size: get("delivery-size"), fit: get("fit"), quality: get("delivery-quality") === undefined ? undefined : Number(get("delivery-quality")) };
    return Object.values(value).some((item) => item !== undefined) ? value : undefined;
  };
  const openRuntime = () => connect({ userDataPath, appRoot: get("app-path"), standalone,
    allowExistingApp: !flags.standalone && group !== "serve",
    noLaunch: Boolean(flags["no-launch"]) || (!standalone && (Boolean(process.env.ITERLAY_USER_DATA_PATH) || Boolean(get("user-data-path")))) || group === "server" });
  if(group==="icon"&&action!=="set"){
    if(action!=="check"||words.length!==2||!get("input"))throw Error("使用 icon check --input <文件>");
    output(checkIcon(await readFile(get("input")!)));
    return;
  }
  if (["project", "plan", "run", "inspect", "export","preview","approve","redo","pack","icon"].includes(group)) {
    if (["project","pack","icon"].includes(group) ? words.length !== 2 : words.length !== 1) throw Error("项目命令参数无效，请查看 iterlay help");
    const command=group==="pack"||group==="icon"?group+"-"+action:group==="project"&&action!=="init"?"project-"+action:group;
    const allowed: Record<string,string[]> = {
      "project-detect":[],"project-recommend":["query"],preview:["run"],approve:["input","run","id","candidate"],redo:["run","id","prompt"],"pack-export":["run","out"],"pack-import":["input"],"icon-set":["names","size","color","stroke-width"],
      "project-template-save":["input"],"project-templates":["name"],"project-template-extract":["name","run","id","prompt"],
      "project-assets":["run","query","category","archived"],"project-label":["run","id","category","tags"],
      "project-archive":["run","id"],"project-restore":["run","id"],project:["name","out","board","template","provider","model","style"], plan:["input"], run:["plan"], inspect:["run"], export:["run","out"]};
    if(!allowed[command])throw Error("未知项目操作");
    for (const key of Object.keys(flags)) if (![...allowed[command],"json","standalone","user-data-path","app-path","timeout","no-launch"].includes(key)) throw Error("该项目命令不支持 --"+key);
    const data = await projectCommand(command, { get, workspace: JSON.stringify([standalone,path.resolve(userDataPath)]), timeout, connect: openRuntime });
    output(data, (group === "run" || group==="redo") && "complete" in data && !data.complete ? {code:"RUN_INCOMPLETE",message:"部分素材未完成，请查看 items。"} : undefined);
    return;
  }
  const runtimeCall = await openRuntime();
  let deliverySupported: Promise<boolean> | undefined;
  const requireDelivery = async () => {
    deliverySupported ??= runtimeCall("status").then((status) => record(status).imageDeliveryVersion === 1);
    if (!await deliverySupported) throw new Error("当前后台尚不支持本地交付，请升级当前工作区的后台；未提交生成请求。");
  };
  const call = async (method: string, args: Record<string, unknown> = {}) => {
    if (method === "retry_image_delivery" || ["generate_image", "edit_image"].includes(method) && args.delivery !== undefined) {
      await requireDelivery();
    }
    if (method === "retry_image_delivery" && args.applyToBoard !== true) {
      if (record(await runtimeCall("status")).exportOnlyDeliveryVersion !== 1) throw new Error("当前后台不支持独立交付文件，请先更新后台；未修改画板或提交生成。");
    }
    return runtimeCall(method, args);
  };
  const recordExports = async (task: Record<string, unknown>) => {
    if (!task.sessionId || !Array.isArray(task.exportedPaths) || !task.exportedPaths.length) return;
    try { await call("record_agent_export", { sessionId: task.sessionId, taskId: task.generationId ?? task.videoGenerationId, exportedPaths: task.exportedPaths }); }
    catch { task.warnings = [...(Array.isArray(task.warnings) ? task.warnings : []), "文件已导出，但创作记录中的导出路径未同步。请保留本次返回的路径。"]; }
  };
  const exportResult = async (task: Record<string, unknown>, paths: string[], video = false): Promise<boolean> => {
    try {
      task.exportedPaths = await exportFiles(call, paths, get("out")!, Boolean(flags.overwrite));
      task.outcome = generationOutcome(task, "succeeded");
      await recordExports(task);
      return true;
    } catch (error) {
      task.outcome = generationOutcome(task, "failed");
      output(task, { code: "EXPORT_FAILED", message: `作品已生成，导出失败，待处理：${error instanceof Error ? error.message : String(error)}。使用原任务 tasks wait${video ? " --kind video" : ""} --out 重试。` });
      return false;
    }
  };
  if (group === "agent") {
    if (action === "context") output(await call("get_agent_context", get("board") ? { boardId: get("board"), ...(flags.node ? { nodeIds: flags.node } : {}) } : {}));
    else if (action === "sessions") output(await call("list_agent_sessions", get("board") ? { boardId: get("board") } : {}));
    else if (action === "show" && id) output(await call("get_agent_session", { sessionId: id }));
    else if (action === "start" && get("board")) output(await call("create_agent_session", { boardId: get("board"), nodeIds: flags.node ?? [], instruction: get("prompt"), title: get("name") }));
    else throw new Error("请使用 agent context|sessions|show <id>|start --board <id>。");
    return;
  }
  if (group === "server" && action === "stop") { output(await call("shutdown")); return; }
  if (group === "status" || group === "doctor") { output(await call("status")); return; }
  if (group === "image" && action === "deliver") {
    const jobId = get("job") ?? id;
    if (!jobId) throw new Error("缺少 --job；请使用 tasks get 返回的 job.id。");
    const result = record(await call("retry_image_delivery", { jobId, delivery: deliveryOptions(), applyToBoard: Boolean(flags["apply-to-board"]) }));
    if (get("out") && record(record(result.job).delivery).status !== "failed") {
      result.status = "succeeded";
      if (!await exportResult(result, (result.images as Array<{ path: string }> ?? []).map((image) => image.path))) return;
    }
    output(result, record(record(result.job).delivery).status === "failed" ? { code: "DELIVERY_FAILED", message: "原图已保留，交付待处理；调整交付参数后重试 image deliver。" } : undefined); return;
  }
  if (group === "providers" && action === "list") { output(await call("list_providers", get("kind") ? { kind: get("kind") } : {})); return; }
  if (group === "providers" && action === "show") { output(await call("get_provider", { providerId: id ?? get("provider") })); return; }
  if ((group === "providers" && ["set", "default", "remove"].includes(action)) || (group === "models" && action === "set")) {
    if (!["image", "video", "audio"].includes(get("kind") ?? "")) throw new Error("配置必须指定 --kind image、video 或 audio。");
    const input: Record<string, unknown> = { kind: get("kind"), action: action === "set" ? "upsert" : action, providerId: id ?? get("provider") };
    if (action !== "set" && !input.providerId) throw new Error("缺少 Provider ID。");
    const fields: Record<string, string> = { name: "name", type: "type", "base-url": "baseUrl", model: "model", voice: "voice", "speech-endpoint": "speechEndpoint", "connection-provider": "connectionProviderId", "api-mode": "apiMode", "generation-endpoint": "generationEndpoint", "reference-endpoint": "referenceEndpoint", "image-control-mode": "imageControlMode" };
    for (const [flag, field] of Object.entries(fields)) if (get(flag) !== undefined) input[field] = get(flag) === "none" && flag === "connection-provider" ? "" : get(flag);
    if (flags["saved-model"]) input.models = flags["saved-model"];
    if (flags.default) input.setDefault = true;
    const keySources = [Boolean(get("api-key-env")), Boolean(flags["api-key-stdin"]), Boolean(flags["clear-api-key"])].filter(Boolean).length;
    if (keySources > 1) throw new Error("密钥参数不能同时使用。");
    if (action !== "set" && (keySources || Object.keys(input).some((key) => !["kind", "action", "providerId"].includes(key)))) throw new Error("默认/删除操作不接受其它配置字段。");
    if (get("api-key-env")) {
      const key = process.env[get("api-key-env")!];
      if (!key?.trim()) throw new Error("指定的 API Key 环境变量为空或不存在。");
      input.apiKey = key.trim();
    }
    if (flags["api-key-stdin"]) {
      if (process.stdin.isTTY) throw new Error("请通过管道向 stdin 提供密钥。");
      const chunks: Buffer[] = []; let bytes = 0;
      for await (const chunk of process.stdin) {
        const buffer = Buffer.from(chunk as Uint8Array); bytes += buffer.length;
        if (bytes > 100_000) throw new Error("API Key 输入过长。");
        chunks.push(buffer);
      }
      const key = Buffer.concat(chunks).toString("utf8").trim();
      if (!key) throw new Error("API Key 输入为空；清除请使用 --clear-api-key。");
      input.apiKey = key;
    }
    if (flags["clear-api-key"]) input.apiKey = "";
    output(await call("configure_provider", input)); return;
  }
  if (group === "models" && action === "list") { output(await call("list_models", { providerId: get("provider") })); return; }
  if (group === "call") {
    if (!action || !listWorkspaceTools().some((tool) => tool.name === action)) throw new Error("未知的工作台操作，请运行 iterlay tools list。");
    const args: unknown = JSON.parse(get("input") ?? "{}");
    if (!args || typeof args !== "object" || Array.isArray(args)) throw new Error("--input 必须是 JSON 对象。");
    output(await call(action, args as Record<string, unknown>)); return;
  }
  let result: unknown;
  const video = group === "video" || get("kind") === "video";
  if (group === "templates") {
    const methods: Record<string, string> = { list: "list_templates", show: "get_template", create: "create_template", update: "update_template" };
    if (!methods[action]) throw new Error("未知模板操作。");
    if (["show", "update"].includes(action) && !id) throw new Error("缺少模板 ID。");
    let input: Record<string, unknown> = {};
    if (get("input")) {
      const parsed: unknown = JSON.parse(await readFile(get("input")!, "utf8"));
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("模板文件必须是 JSON 对象。");
      input = parsed as Record<string, unknown>;
    }
    for (const [flag, field] of Object.entries({ name: "name", prompt: "prompt", description: "description", category: "category", mode: "mode", "use-case": "useCase", "expected-prompt": "expectedPrompt" })) {
      if (get(flag) !== undefined) input[field] = get(flag);
    }
    if (id) input.templateId = id;
    output(await call(methods[action], input)); return;
  }
  if (group === "boards") {
    const methods: Record<string, string> = { list: "list_boards", create: "create_board", show: "get_board", open: "open_board", active: "get_active_board" };
    if (!methods[action]) throw new Error("未知画板操作。");
    output(await call(methods[action], { boardId: id, name: get("name") })); return;
  }
  if (group === "assets") {
    if (action === "list") { output(await call("list_assets")); return; }
    if (action === "import" && get("input")) { output({ path: await importFile(call, get("input")!, get("board")) }); return; }
    if (action === "export" && get("path") && get("out")) { output({ paths: await exportFiles(call, [get("path")!], get("out")!, Boolean(flags.overwrite)) }); return; }
    throw new Error("素材操作缺少参数。运行 iterlay help 查看用法。");
  }
  if (group === "image" && action === "slice") {
    if ([get("input"), get("path"), get("node")].filter(Boolean).length !== 1) throw new Error("切图须指定且仅指定 --input、--path 或 --node。");
    const args: Record<string, unknown> = {};
    for (const key of ["rows", "columns", "margin", "gap"]) if (get(key) !== undefined) args[key] = Number(get(key));
    if (get("crops")) args.crops = JSON.parse(get("crops")!);
    // Resolve/create the board only after local argument validation.
    if (args.crops === undefined && (!get("rows") || !get("columns"))) throw new Error("请指定 --rows 和 --columns，或 --crops JSON。");
    const boardId = get("board") ?? String(record(await call("resolve_generation_board")).boardId);
    args.boardId = boardId;
    if (get("node")) args.nodeId = get("node");
    else args.sourcePath = get("path") ?? await importFile(call, get("input")!, boardId);
    const sliced = record(await call("slice_image", args));
    if (get("out")) {
      try { sliced.exportedPaths = await exportFiles(call, (sliced.images as Array<{ path: string }>).map((image) => image.path), path.resolve(get("out")!) + path.sep, Boolean(flags.overwrite)); }
      catch (error) { throw new Error(`切图已保存到画板 ${boardId}；导出失败，可用 assets export 重试：${error instanceof Error ? error.message : String(error)}`); }
    }
    output(sliced); return;
  }
  if (group === "tasks" && action === "list") { output(await call("list_tasks")); return; }
  if (group === "tasks" && action === "cancel") {
    if (!id) throw new Error("缺少任务 ID。");
    if (video) throw new Error("视频远端取消不在此操作范围；仅停止等待不会停止远端任务。");
    output(await call("cancel_generation",{generationId:id})); return;
  }
  if (group === "tasks" && (action === "get" || action === "wait")) {
    if (!id) throw new Error("缺少任务 ID。");
    result = await call(video ? "get_video_generation_status" : "get_generation_status", video ? { videoGenerationId: id } : { generationId: id });
    if (action === "get") { const r = record(result); delete r.previewImageDataUrls; output(r); return; }
  } else if ((group === "image" && (action === "generate" || action === "edit")) || (group === "video" && action === "generate")) {
    if (video && deliveryOptions()) throw new Error("本地图片交付参数仅用于图片生成与编辑。");
    if (video && get("template")) throw new Error("--template 目前只支持图片生成和编辑。");
    if (!get("prompt")?.trim()) throw new Error("缺少 --prompt。");
    if (action === "edit" && !get("input")) throw new Error("缺少 --input。");
    if (!video && deliveryOptions()) await requireDelivery();
    let boardId = get("board");
    let continuation: Record<string, unknown> | undefined;
    if (get("session")) {
      if (record(await call("status")).agentWorkflowVersion !== 1) throw new Error("当前后台不支持创作续接，请先更新后台；未提交生成。");
      continuation = record(await call("get_agent_session", { sessionId: get("session") }));
      if (boardId && boardId !== continuation.boardId) throw new Error("指定画板与创作记录不一致，未提交生成。");
      boardId = String(continuation.boardId);
    }
    if (!boardId) {
      boardId = String(record(await call("resolve_generation_board")).boardId);
    }
    const args: Record<string, unknown> = { templateId: get("template"), boardId, prompt: get("prompt"), providerId: get("provider"), model: get("model"), size: get("size"), quality: get("quality"), background: get("background"), style: get("style"), n: get("n") ? Number(get("n")) : 1 };
    if (continuation) {
      args.sessionId = get("session");
      const previous = (Array.isArray(continuation.tasks) ? continuation.tasks : []).filter(task => record(task).kind === (video ? "video" : "image")).at(-1);
      args.providerId ??= record(previous).providerId;
      args.model ??= record(previous).model;
    }
    if (!video) { args.delivery = deliveryOptions(); args.outputFormat = get("output-format"); args.frameCount = get("frames") ? Number(get("frames")) : undefined; args.frameDurationMs = get("frame-duration-ms") ? Number(get("frame-duration-ms")) : undefined; }
    if (flags.reference) args[video ? "referenceImagePaths" : "referencePaths"] = await Promise.all(flags.reference.map((file) => importFile(call, file, boardId, true)));
    if (action === "edit") { if (!get("input")) throw new Error("缺少 --input。"); args.sourcePath = await importFile(call, get("input")!, boardId, true); }
    if (video) { args.aspectRatio = get("ratio"); args.durationSeconds = get("duration") ? Number(get("duration")) : undefined; args.resolution = get("resolution"); }
    args.requestId = get("request-id") ?? randomUUID();
    if (!video) process.stderr.write(`提交请求 ${String(args.requestId)}\n`);
    try { result = await call(video ? "generate_video" : action === "edit" ? "edit_image" : "generate_image", args); }
    catch (error) { throw new Error(`${error instanceof Error ? error.message : String(error)}${video ? "" : `；请求 ID ${String(args.requestId)}，请先查询任务状态再决定是否重新生成。`}`); }
    if (flags.async) { output(result); return; }
  } else throw new Error("未知命令。运行 iterlay help 查看用法。");
  let task = record(result);
  const taskId = task.generationId ?? task.videoGenerationId;
  if (typeof taskId !== "string") throw new Error("任务不存在或未返回任务 ID。");
  process.stderr.write(`任务 ${taskId}；Ctrl+C 结束等待，可用 tasks wait ${taskId}${video ? " --kind video" : ""} 继续。\n`);
  const deadline = Date.now() + timeout * 1000;
  while (!["succeeded", "completed", "failed", "cancelled", "interrupted", "unknown"].includes(String(task.status))) {
    if (Date.now() >= deadline) throw new Error(`等待超时，任务仍可查询：${taskId}`);
    await new Promise((resolve) => setTimeout(resolve, 1000));
    task = record(await call(video ? "get_video_generation_status" : "get_generation_status", video ? { videoGenerationId: taskId } : { generationId: taskId }));
  }
  delete task.previewImageDataUrls;
  if (["failed", "cancelled", "interrupted", "unknown"].includes(String(task.status))) throw new Error(`任务 ${taskId}：${String(task.error ?? task.status)}`);
  if (!video && record(record(task.job).delivery).status === "failed") {
    process.exitCode = 1;
    process.stderr.write(`原图已生成并保留，本地交付未完成。使用 image deliver --job ${String(record(task.job).id)} 重试，不会再次调用模型。\n`);
  }
  if (get("out") && (video || record(record(task.job).delivery).status !== "failed")) {
    const paths = video ? [String(record(task.video).path)] : (task.images as Array<{ path: string }> ?? []).map((image) => image.path);
    if (!await exportResult(task, paths, video)) return;
  }
  task.outcome ??= generationOutcome(task);
  output(task, !video && record(record(task.job).delivery).status === "failed" ? { code: "DELIVERY_FAILED", message: "图片已生成，原图已保留，交付待处理。" } : undefined);
}
void main().catch((error) => {
  const message = error instanceof Error ? error.message : String(error);
  if (process.argv.includes("--json")) process.stdout.write(JSON.stringify({ schemaVersion: 1, ok: false, error: { code: "ITERLAY_ERROR", message } }) + "\n");
  else process.stderr.write(`iterlay：${message}\n`);
  process.exitCode = 1;
});
