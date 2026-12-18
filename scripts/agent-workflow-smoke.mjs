import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createServer } from "node:http";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";

const root = process.cwd();
const userData = process.env.ITERLAY_WORKFLOW_QA_USER_DATA;
const url = process.env.ITERLAY_WORKFLOW_QA_URL;
const browserSession = process.env.ITERLAY_WORKFLOW_QA_BROWSER;
assert(userData && url && browserSession, "请指定隔离数据、开发页和已授权的浏览器会话。");
assert(path.resolve(userData).startsWith(path.join(root, "tmp") + path.sep));
assert(["127.0.0.1", "localhost"].includes(new URL(url).hostname));
const output = path.join(root, "output/agent-workflow-20261208", String(Date.now()));
await mkdir(output, { recursive: true });
const exec = promisify(execFile);
const browser = async (...args) => {
  const { stdout } = await exec("agent-browser", ["--session", browserSession, "--json", ...args], { maxBuffer: 10 * 1024 * 1024 });
  const result = JSON.parse(stdout); assert(result.success, result.error); return result.data;
};
const evaluate = async source => (await browser("eval", "-b", Buffer.from(source).toString("base64"))).result;
const cli = async (...args) => {
  const { stdout } = await exec(process.execPath, [path.join(root, "cli/dist/main.js"), ...args,
    "--app-path", root, "--user-data-path", userData, "--no-launch", "--json"], { maxBuffer: 10 * 1024 * 1024, env: { ...process.env, ITERLAY_QA_FAKE_KEY: "offline-test-only" } });
  const result = JSON.parse(stdout); assert(result.ok, JSON.stringify(result.error)); return result.data;
};
const wait = async (check, name) => {
  const deadline = Date.now() + 25_000;
  while (Date.now() < deadline) {
    try { if (await check()) return; } catch { /* 等待已知开发服务或视图就绪。 */ }
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error("等待超时：" + name);
};
const results = [];
const record = (name, detail) => { results.push({ name, passed: true, detail }); console.log("通过：" + name); };
const fixture = await readFile("demo-assets/lamp-sage.jpg");
const pending = [];
let fixtureCalls = 0;
const provider = createServer((request, response) => {
  request.resume();
  request.on("end", () => {
    fixtureCalls++;
    pending.push(() => response.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ data: [{ b64_json: fixture.toString("base64") }] })));
  });
});
await new Promise(resolve => provider.listen(0, "127.0.0.1", resolve));
let failure;
try {
  await browser("open", url);
  await browser("set", "viewport", "1366", "900");
  await wait(() => evaluate("Boolean(window.imageWorkbench && document.documentElement.dataset.workbenchConnection==='connected')"), "开发页连接");
  await evaluate(`(async()=>{const api=window.imageWorkbench;await api.updateSettings({memoryEnabled:false,boardAssistantEnabled:false,editSmartSuggestionsEnabled:false,boardAssistantAwarenessEnabled:false,boardAssistantIntentSuggestionsEnabled:false,language:'zh-CN',theme:'light'});for(const name of ['board','library','gallery','edit','demo-start'])await api.markOnboardingSeen('iterlay.onboarding.'+name+'.v1','completed');return true;})()`);
  await browser("reload");
  await wait(() => evaluate("document.documentElement.dataset.workbenchConnection==='connected'"), "配置重载");
  const board = await cli("boards", "create", "--name", "Agent 工作流离线验收");
  const imported = await cli("assets", "import", "--input", path.join(root, "demo-assets/lamp-sage.jpg"), "--board", board.id);
  const next = await cli("assets", "import", "--input", path.join(root, "demo-assets/lamp-dusk.jpg"));
  const saved = await cli("boards", "show", board.id);
  const node = saved.nodes.find(node => node.imagePath === imported.path); assert(node);
  await evaluate(`window.imageWorkbench.appendBoardNodeVersions(${JSON.stringify(board.id)},${JSON.stringify(node.id)},[{imagePath:${JSON.stringify(next.path)},jobId:'offline-v2'}])`);
  await cli("boards", "open", board.id);
  await wait(() => evaluate(`Boolean(document.querySelector('[data-id="${node.id}"]'))`), "源图显示");
  await browser("click", `[data-id="${node.id}"]`);
  await wait(async () => (await cli("agent", "context")).images.some(image => image.nodeId === node.id && image.sourceVersionId === "offline-v2"), "选择同步");
  await cli("call", "set_image_version", "--input", JSON.stringify({ boardId: board.id, nodeId: node.id, versionIndex: 0 }));
  await wait(async () => (await cli("agent", "context")).images[0]?.sourcePath === imported.path, "源版本切换");
  record("App 选择及版本可由 CLI 准确读取", { boardId: board.id, nodeId: node.id });

  // 只替代外部 Agent 启动边界；选图、固定版本和记录持久化均走真实后台。
  await evaluate(`(()=>{const api=window.imageWorkbench;window.__qaHandoffs=[];api.handoffToAgent=async input=>{window.__qaHandoffs.push(input);const session=input.sessionId?await api.getAgentSession(input.sessionId):await api.createAgentSession(input);window.__qaSession=session.id;return {sessionId:session.id,agent:'codex',delivery:'draft',contextPath:'offline-launcher-stub'};};return true;})()`);
  await browser("find", "role", "button", "click", "--name", "Agent 创作", "--exact");
  await browser("find", "role", "menuitem", "click", "--name", "交接图片与继续创作", "--exact");
  await browser("wait", "--text", "想怎么修改？");
  await browser("find", "role", "textbox", "fill", "只改背景，保留灯具和构图", "--name", "想怎么修改？", "--exact");
  await cli("call", "set_image_version", "--input", JSON.stringify({ boardId: board.id, nodeId: node.id, versionIndex: 1 }));
  await browser("find", "role", "button", "click", "--name", "交给 Agent", "--exact");
  await browser("wait", "--text", "已打开 Codex 草稿");
  const sessionId = await evaluate("window.__qaSession");
  const session = await cli("agent", "show", sessionId);
  assert.equal(session.sources[0].sourcePath, imported.path);
  assert.equal(session.sources[0].sourceVersionId, node.jobId);
  assert.equal(await evaluate("window.__qaHandoffs.length"), 1);
  await browser("screenshot", path.join(output, "handoff-light.png"));
  record("一次交接保留打开面板时的固定源版本", { sessionId, externalLauncher: "stubbed" });

  await cli("providers", "set", "--kind", "image", "--provider", "offline-workflow", "--type", "openai-compatible", "--base-url", `http://127.0.0.1:${provider.address().port}`,
    "--model", "offline-fixture", "--api-key-env", "ITERLAY_QA_FAKE_KEY", "--default");
  const task = await cli("image", "generate", "--session", sessionId, "--provider", "offline-workflow", "--model", "offline-fixture", "--prompt", "仅使用本地固定图片",
    "--request-id", "workflow-qa-" + Date.now(), "--async");
  await wait(() => pending.length === 1, "本地图片服务接收请求");
  await browser("wait", "--text", "正在处理");
  pending.shift()();
  const completed = await cli("tasks", "wait", task.generationId, "--out", path.join(output, "generated.png"));
  await browser("wait", "--text", "已完成");
  assert.equal(completed.sessionId, sessionId); assert(completed.links.nodes[0].url.includes(board.id));
  await browser("screenshot", path.join(output, "completed-light.png"));
  await browser("set", "viewport", "860", "650");
  assert(await evaluate("(()=>{const panel=[...document.querySelectorAll('[role=dialog]')].find(element=>element.querySelector('h2')?.textContent==='交给 Agent');const r=panel.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight;})()"));
  await browser("screenshot", path.join(output, "completed-narrow.png"));
  await browser("set", "viewport", "1366", "900");
  record("真实后台任务状态自动更新并返回结果直达链接", { taskId: task.generationId, nodeId: completed.links.nodes[0].nodeId });

  const beforeDelivery = await cli("boards", "show", board.id);
  const delivered = await cli("image", "deliver", "--job", completed.job.id, "--delivery-format", "jpeg", "--delivery-size", "600x600", "--fit", "contain", "--out", path.join(output, "delivery.jpg"));
  assert.equal(delivered.appliedToBoard, false);
  assert.deepEqual((await cli("boards", "show", board.id)).nodes, beforeDelivery.nodes);
  const bytes = await readFile(path.join(output, "delivery.jpg")); assert.equal(bytes.subarray(0, 2).toString("hex"), "ffd8");
  const dimensions = await exec(process.execPath, ["resources/skills/iterlay-cli/scripts/validate-image-batch.mjs", "--expected", "600x600", path.join(output, "delivery.jpg")]);
  assert.equal(JSON.parse(dimensions.stdout).ok, true);
  const recorded = await cli("agent", "show", sessionId);
  assert(recorded.tasks.some(entry => entry.exportedPaths?.includes(path.join(output, "delivery.jpg"))));
  record("另存 JPG 不修改画板，导出路径可跨聊天查询", { width: 600, height: 600, fixtureCalls });
  await cli("image", "deliver", "--job", completed.job.id, "--delivery-format", "webp", "--apply-to-board");
  const applied = await cli("boards", "show", board.id);
  assert.notDeepEqual(applied.nodes, beforeDelivery.nodes);
  assert.equal(fixtureCalls, 1);
  record("明确应用交付规格才修改画板，且没有追加模型请求", {});

  await browser("find", "role", "button", "click", "--name", "查看创作结果", "--exact");
  await wait(() => evaluate("![...document.querySelectorAll('[role=dialog]')].some(element=>element.querySelector('h2')?.textContent==='交给 Agent')"), "结果定位关闭面板");
  await browser("reload");
  await wait(() => evaluate("document.documentElement.dataset.workbenchConnection==='connected'"), "重载恢复");
  assert((await cli("agent", "sessions", "--board", board.id)).some(entry => entry.id === sessionId));
  record("点击可回到结果，页面重载后仍可续接原创作", {});
  await evaluate("window.imageWorkbench.updateSettings({theme:'dark'})");
  await browser("reload");
  await wait(() => evaluate("document.documentElement.dataset.workbenchConnection==='connected'&&document.documentElement.classList.contains('dark')"), "深色主题加载");
  await cli("boards", "open", board.id);
  await wait(() => evaluate("Boolean(document.querySelector('button[aria-label=\"Agent 创作\"]'))"), "深色画板就绪");
  await browser("find", "role", "button", "click", "--name", "Agent 创作", "--exact");
  await browser("find", "role", "menuitem", "click", "--name", "交接图片与继续创作", "--exact");
  await browser("wait", "--text", "最近创作");
  await browser("wait", "--fn", "(()=>{const panel=[...document.querySelectorAll('[role=dialog]')].find(element=>element.querySelector('h2')?.textContent==='交给 Agent');return panel&&panel.getAttribute('aria-busy')==='false';})()");
  await browser("wait", "--fn", "(()=>{const panel=[...document.querySelectorAll('[role=dialog]')].find(element=>element.querySelector('h2')?.textContent==='交给 Agent');return panel&&Number(getComputedStyle(panel).backgroundColor.match(/\\d+/)[0])<100;})()");
  await browser("screenshot", path.join(output, "completed-dark.png"));
  record("深色主题与窄窗口布局验收", { sizes: ['1366x900', '860x650'] });
} catch (error) { failure = error; }
finally {
  provider.closeAllConnections(); await new Promise(resolve => provider.close(resolve));
  await writeFile(path.join(output, "report.json"), JSON.stringify({ passed: !failure, realModelCalls: 0, fixtureCalls, externalAgentLaunch: "stubbed", results, error: failure?.message }, null, 2));
  console.log("验收报告：" + path.join(output, "report.json"));
  await browser("close").catch(() => undefined);
}
if (failure) throw failure;
