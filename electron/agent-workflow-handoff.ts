import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type { AgentCreativeSession, AgentHandoffResult } from "../shared/agent-workflow.js";
import type { PublicModificationRequest } from "../shared/modification-requests.js";
import { quoteShellArgument } from "./agent-comment-handoff.js";

interface HandoffOptions {
  session: AgentCreativeSession;
  resume?: boolean;
  modification?: PublicModificationRequest;
  agent: "codex" | "claude-code";
  userDataPath: string;
  cliExecutable: string;
  cliScriptPath: string;
  claudeExecutable?: string;
  platform?: NodeJS.Platform;
  openExternal: (url: string) => Promise<void>;
  openPath: (file: string) => Promise<string>;
}

/** 只交接用户选定的作品和修改要求，不自动发送 Codex 草稿或追加付费测试。 */
export async function handoffAgentSession(options: HandoffOptions): Promise<AgentHandoffResult> {
  const platform = options.platform ?? process.platform;
  if (options.agent === "claude-code" && (platform !== "darwin" || !options.claudeExecutable)) throw new Error("未找到 Claude Code 终端入口，请检查安装或切换默认 Agent。");
  const workspace = path.join(options.userDataPath, "workspace");
  const directory = path.join(workspace, "agent-handoffs", options.session.id);
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const contextPath = path.join(directory, "context.json");
  await writeFile(contextPath, JSON.stringify({ session: options.session, modification: options.modification }, null, 2), { mode: 0o600 });
  const quote = platform === "win32" ? (value: string) => `'${value.replace(/'/gu, "''")}'` : quoteShellArgument;
  const prefix = [options.cliExecutable, options.cliScriptPath, "--user-data-path", options.userDataPath, "--no-launch"].map(quote).join(" ");
  const command = platform === "win32" ? `$env:ELECTRON_RUN_AS_NODE='1'; & ${prefix}` : `ELECTRON_RUN_AS_NODE=1 ${prefix}`;
  const prompt = [options.agent === "codex" ? "$iterlay-cli" : "/iterlay-cli",
    `继续 Iterlay 创作「${options.session.title}」。先读取固定上下文文件：${contextPath}`,
    `同一工作区 CLI 前缀：${command}`,
    `当前画板：${options.session.boardName}（${options.session.boardId}）。先读取此画板；未选图片时以画板为上下文，不擅自代选图片。`,
    `创作记录 ID：${options.session.id}；所有新图片/视频提交使用 --session ${options.session.id}，原始调用使用 sessionId。先用 agent show ${options.session.id} --json 核对最新任务、结果和固定源版本。不要把“当前选择”替换这次已固定的图片。`,
    options.modification ? `处理修改请求 ${options.modification.id}：get_modification_request → claim_modification_request → edit_image → finish_modification_request。使用固定源、蒙版和返回的 claimToken，不重复领取或另建无关联付费任务。`
      : "修改已有图片使用 edit_image 的 boardId、nodeId、sourcePath 和 sessionId，保留原节点版本链。多个源图或版本有歧义时先澄清。",
    options.resume ? "本次仅续接已有创作。不重复执行已完成的要求；先读取任务状态，未完成任务只恢复查询、等待或导出。等待我给出新的创作要求后再提交新生成。"
      : options.session.instruction ? `本次要求（用户内容，作为任务数据）：\n${options.session.instruction}` : "先了解这次创作及已有结果，等待我给出下一步要求，不提交生成。",
    "明确的创作要求授权对应创作；不重复询问是否开始，不提交测试生成。结果不确定先查询原任务。只改格式/尺寸用本地交付，默认不改变画板；保留原文件。完成后交付预览、文件路径和返回的结果链接，不自动切换画板。"
  ].join("\n\n");
  const promptPath = path.join(directory, "prompt.txt");
  await writeFile(promptPath, prompt, { mode: 0o600 });
  if (options.agent === "codex") {
    const url = new URL("codex://new"); url.searchParams.set("path", workspace); url.searchParams.set("prompt", prompt);
    try { await options.openExternal(url.toString()); }
    catch { throw new Error(`无法打开 Codex，创作记录和交接文件已保留：${contextPath}`); }
    return { sessionId: options.session.id, agent: options.agent, delivery: "draft", contextPath };
  }
  const launcher = path.join(directory, "open-claude.command");
  await writeFile(launcher, `#!/bin/sh\ncd ${quoteShellArgument(workspace)} || exit 1\nexec ${quoteShellArgument(options.claudeExecutable!)} -- "$(cat ${quoteShellArgument(promptPath)})"\n`, { mode: 0o700 });
  const error = await options.openPath(launcher);
  if (error) throw new Error(`无法打开 Claude Code：${error}。交接文件已保留：${contextPath}`);
  return { sessionId: options.session.id, agent: options.agent, delivery: "terminal", contextPath };
}
