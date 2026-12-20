import { useConfirmAction } from "@/components/ui/use-confirm-action";
import { useEffect, useState } from "react";
import { Check, CheckCircle2, ChevronDown, CodeXml, Copy, Download, Loader2, RefreshCw, Terminal, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { NativeSelect } from "@/components/ui/native-select";
import { getImageWorkbenchApi, getWorkbenchErrorMessage } from "@/lib/image-workbench-api";
import { buildCliGuideCommands, CODING_AGENT_NAMES } from "@/lib/cli-getting-started";
import { useUiLocale, useUiText } from "@/i18n";
import type { CodingAgentId, CodingAgentIntegrationStatus, CodingAgentStatus } from "@shared/agent-integration";
import { SettingsGroup, SettingsPageHeader, SettingsRow } from "./SettingsPrimitives";
import { CliDefaultBoardSettings } from "./CliDefaultBoardSettings";
import { AgentStarterGuide } from "./AgentStarterGuide";
import "./coding-agent-settings.css";

type Feedback = { scope: string; message: string; error?: boolean };
const primaryAgents = new Set<CodingAgentId>(["codex", "claude-code"]);
const invocation = (agent: CodingAgentId): string | undefined => agent === "codex" ? "$iterlay-cli" : agent === "claude-code" ? "/iterlay-cli" : undefined;
function defaultTool(status: CodingAgentIntegrationStatus, saved?: CodingAgentId): CodingAgentId {
  if (saved) return saved;
  return status.clients.find(agent => primaryAgents.has(agent.id) && agent.skillInstalled)?.id ?? "codex";
}

export function CodingAgentSettings({ disabled, providerReady, onOpenModels, onImportBoard, onOpenBoards }: {
  disabled: boolean;
  providerReady: boolean;
  onOpenModels: () => void;
  onImportBoard?: () => void;
  onOpenBoards?: () => void;
}): React.ReactElement {
  const uiText = useUiText();
  const { confirmAction, confirmationDialog } = useConfirmAction();
  const locale = useUiLocale();
  const [status, setStatus] = useState<CodingAgentIntegrationStatus | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [defaultAgent, setDefaultAgent] = useState<CodingAgentId | null>(null);

  useEffect(() => {
    if (disabled) return;
    let disposed = false;
    const api = getImageWorkbenchApi();
    void Promise.all([api.getCodingAgentStatus(), api.getSettings()])
      .then(([result, settings]) => { if (!disposed) {
        setStatus(result);
        setDefaultAgent(defaultTool(result, settings.defaultCodingAgent));
      } })
      .catch(error => { if (!disposed) setFeedback({ scope: "refresh", error: true,
        message: getWorkbenchErrorMessage(error, "无法读取配置，请重新检测。") }); });
    return () => { disposed = true; };
  }, [disabled]);

  async function changeDefaultAgent(agent: CodingAgentId): Promise<void> {
    setBusy("default-agent"); setFeedback(null);
    try {
      await getImageWorkbenchApi().updateSettings({ defaultCodingAgent: agent });
      setDefaultAgent(agent);
      setFeedback({ scope: "default-agent", message: uiText("已保存") });
    } catch (error) { setFeedback({ scope: "default-agent", error: true,
      message: getWorkbenchErrorMessage(error, uiText("保存失败，请重试。")) }); }
    finally { setBusy(null); }
  }

  async function perform(scope: string, action: () => Promise<CodingAgentIntegrationStatus>): Promise<void> {
    setBusy(scope); setFeedback(null);
    try {
      const next = await action(); setStatus(next);
      setFeedback({ scope, ...(scope === "cli" && next.cli.error
        ? { error: true, message: next.cli.error }
        : { message: uiText(scope.startsWith("install:") ? "配置已保存，请在工具中新开会话。" : scope.startsWith("remove:") ? "配置已移除" : "已更新") }) });
      window.dispatchEvent(new Event("iterlay:agent-status-changed"));
    } catch (error) { setFeedback({ scope, error: true, message: getWorkbenchErrorMessage(error, uiText("操作未完成，请重试。")) }); }
    finally { setBusy(null); }
  }

  async function refresh(): Promise<void> {
    await perform("refresh", async () => {
      const api = getImageWorkbenchApi();
      const [next, settings] = await Promise.all([api.getCodingAgentStatus(), api.getSettings()]);
      setDefaultAgent(defaultTool(next, settings.defaultCodingAgent));
      return next;
    });
  }

  async function copy(value: string, key: string): Promise<void> {
    try { await navigator.clipboard.writeText(value); setCopied(key); setFeedback(null); }
    catch { setFeedback({ scope: key, error: true, message: uiText("复制失败，请手动选择并复制文本。") }); }
  }

  function feedbackFor(scope: string): React.ReactNode {
    return feedback?.scope === scope ? <p className={feedback.error ? "coding-agent-error" : "coding-agent-feedback"}
      role={feedback.error ? "alert" : "status"}>{!feedback.error ? <CheckCircle2 aria-hidden="true" /> : null}{feedback.message}</p> : null;
  }

  const locked = disabled || Boolean(busy);
  const cliReady = Boolean(status?.cli.installed && status.cli.pathConfigured && !status.cli.error);
  const commands = buildCliGuideCommands(status?.cli, locale === "en-US", status?.development);
  const otherAgents = status?.clients.filter(agent => !primaryAgents.has(agent.id)) ?? [];

  function agentRow(agent: CodingAgentStatus): React.ReactElement {
    const title = CODING_AGENT_NAMES[agent.id];
    const configured = agent.skillInstalled && !agent.legacyConfigured;
    const command = invocation(agent.id);
    const key = `install:${agent.id}`;
    const description = agent.legacyConfigured ? "发现旧版配置，更新后即可使用。" : configured
      ? "使用说明已配置，请在工具中新开会话。" : agent.detected
        ? "已找到程序，点击配置以添加 Iterlay 使用说明。" : agent.detection === "config-only"
          ? "已找到配置目录，尚未检测到程序。" : "尚未检测到程序，也可以先保存配置。";
    return <div className="coding-agent-client" key={agent.id} data-agent={agent.id}>
      <div className="coding-agent-client-main">
        <span className="coding-agent-avatar" aria-hidden="true">{agent.id === "codex" ? <Terminal /> : <CodeXml />}</span>
        <div className="coding-agent-info">
          <div className="coding-agent-name"><strong>{title}</strong><span className="coding-agent-state" data-ready={configured}>{uiText(configured ? "已配置" : agent.legacyConfigured ? "需要更新" : "未配置")}</span></div>
          <p>{uiText(description)}{configured && command ? <> <code>{command}</code></> : null}</p>
        </div>
        {configured && command ? <Button variant="outline" size="sm" disabled={locked}
          aria-label={uiText("复制 {{ui:0}} 使用命令", [title])} onClick={() => void copy(command, `invoke:${agent.id}`)}>
          {copied === `invoke:${agent.id}` ? <Check /> : <Copy />}{uiText(copied === `invoke:${agent.id}` ? "已复制" : "复制命令")}
        </Button> : <Button variant="outline" size="sm" disabled={locked}
          aria-label={uiText("配置 {{ui:0}}", [title])} onClick={() => void perform(key, () => getImageWorkbenchApi().installAgentSkill(agent.id))}>
          {busy === key ? <Loader2 className="animate-spin" /> : null}{uiText(busy === key ? "正在配置…" : agent.legacyConfigured ? "更新配置" : configured ? "重新配置" : "配置")}
        </Button>}
      </div>
      {feedbackFor(key)}{feedbackFor(`invoke:${agent.id}`)}
    </div>;
  }

  return <div className="coding-agent-settings" data-testid="coding-agent-settings">
    {confirmationDialog}
    <SettingsPageHeader title="Coding Agent" description={uiText("让编程工具使用 Iterlay 的画板和生图能力。")}
      actions={<Button variant="ghost" size="sm" disabled={locked} onClick={() => void refresh()}>
        {busy === "refresh" ? <Loader2 className="animate-spin" /> : <RefreshCw />}{uiText("重新检测")}
      </Button>} />
    <div className="coding-agent-body">
      {feedbackFor("refresh")}
      <SettingsGroup title={uiText("常用设置")}>
        <SettingsRow title={uiText("默认编程工具")} description={uiText("从画板打开的工具；首页聊天在输入框中另选。")}
          stackControlOnNarrow control={<NativeSelect aria-label={uiText("默认编程工具")} className="w-44" value={defaultAgent ?? ""}
            disabled={locked || defaultAgent === null} onChange={event => {
              const value = event.target.value;
              if (value === "codex" || value === "claude-code") void changeDefaultAgent(value);
            }}>
            {defaultAgent === null ? <option value="">{uiText("正在读取…")}</option> : null}
            {defaultAgent && !primaryAgents.has(defaultAgent) ? <option value={defaultAgent} disabled>{CODING_AGENT_NAMES[defaultAgent]}</option> : null}
            <option value="codex">Codex</option><option value="claude-code">Claude Code</option>
          </NativeSelect>}>
          {feedbackFor("default-agent")}
        </SettingsRow>
        <CliDefaultBoardSettings disabled={locked} />
      </SettingsGroup>

      <SettingsGroup title={uiText("编程工具")}>
        <p className="coding-agent-intro">{uiText("配置会添加 Iterlay 使用说明（Skill），让工具知道如何操作画板。")}</p>
        {!status && feedback?.error ? <p className="coding-agent-note">{uiText("点击右上角“重新检测”重试。")}</p> : !status ? <div className="coding-agent-loading" aria-busy="true"><Skeleton className="h-16 w-full" /><Skeleton className="h-16 w-full" /></div> : <>
          {status.clients.filter(agent => primaryAgents.has(agent.id)).map(agentRow)}
          {otherAgents.length ? <details className="coding-agent-other">
            <summary><span>{uiText("其他编程工具")}<span className="coding-agent-count">{otherAgents.length}</span></span><ChevronDown aria-hidden="true" /></summary>
            {otherAgents.map(agentRow)}
          </details> : null}
        </>}
      </SettingsGroup>

      <SettingsGroup title={uiText("运行环境")}>
        <SettingsRow title={uiText("Iterlay 命令行工具")} description={uiText("编程工具通过它读取画板、生成图片和导出文件。")}
          stackControlOnNarrow control={<div className="coding-agent-environment-action"><span className="coding-agent-state" data-ready={cliReady}>{uiText(!status ? "检测中…" : cliReady ? "可用" : "需要配置")}</span>
            <Button variant="outline" size="sm" disabled={locked || !status} onClick={() => void perform("cli", () => getImageWorkbenchApi().installCli())}>
              {busy === "cli" ? <Loader2 className="animate-spin" /> : <Download />}{uiText(status?.cli.installed ? "检查与修复" : "安装")}
            </Button></div>}>
          {status?.cli.error || feedback?.scope === "cli" ? <>
            {status?.cli.error && feedback?.scope !== "cli" ? <p className="coding-agent-error" role="alert">{status.cli.error}</p> : null}
            {feedbackFor("cli")}
          </> : null}
        </SettingsRow>
        <SettingsRow title={uiText("图片模型")} description={uiText(providerReady ? "沿用“模型与服务”中的图片模型。" : "生成图片前，请先配置图片模型。")}
          stackControlOnNarrow control={<div className="coding-agent-environment-action"><span className="coding-agent-state" data-ready={providerReady}>{uiText(providerReady ? "已配置" : "未配置")}</span>
            <Button variant="outline" size="sm" disabled={locked} onClick={onOpenModels}>{uiText(providerReady ? "管理模型" : "配置模型")}</Button></div>} />
      </SettingsGroup>

      <details className="coding-agent-details">
        <summary><span>{uiText("使用方法与示例")}</span><ChevronDown aria-hidden="true" /></summary>
        <div className="coding-agent-detail-content"><p>{uiText("配置后，在编程工具中新开会话，粘贴下面的命令或示例任务。")}</p>
          <AgentStarterGuide disabled={locked} defaultAgent={defaultAgent ?? "codex"} onCopy={copy} copied={copied} onImportBoard={onImportBoard} onOpenBoards={onOpenBoards} />
          {feedback?.scope.startsWith("starter:") ? feedbackFor(feedback.scope) : null}
        </div>
      </details>
      <details className="coding-agent-details">
        <summary><span>{uiText("高级维护")}</span><ChevronDown aria-hidden="true" /></summary>
        <div className="coding-agent-detail-content">
          <p>{uiText("查看安装位置，或重新安装、移除某个工具的 Iterlay 使用说明。")}</p>
          {status?.development ? <p>{uiText("开发工作区：安装与 Skill 配置仅写入测试目录。")}</p> : null}
          {status?.cli.path ? <div><strong>{uiText("命令行工具位置")}</strong><code>{status.cli.path}</code><Button size="sm" variant="outline" onClick={() => void copy(status.cli.path, "path")}>{uiText(copied === "path" ? "已复制" : "复制路径")}</Button>{feedbackFor("path")}</div> : null}
          <div><strong>{uiText("终端检查命令")}</strong><code>{commands.providers}</code><Button size="sm" variant="outline" aria-label={uiText("复制终端检查命令")} disabled={locked} onClick={() => void copy(commands.providers, "command")}>
            {copied === "command" ? <Check /> : <Copy />}{uiText(copied === "command" ? "已复制" : "复制命令")}
          </Button>{feedbackFor("command")}</div>
          {status?.clients.map(agent => <div className="coding-agent-maintenance" key={agent.id}><strong>{CODING_AGENT_NAMES[agent.id]}</strong><code>{agent.skillPath}</code><div className="coding-agent-detail-actions">
            <Button size="sm" variant="outline" disabled={locked} onClick={() => void perform(`maintenance:${agent.id}`, () => getImageWorkbenchApi().installAgentSkill(agent.id))}>{uiText("重新安装说明")}</Button>
            {agent.skillInstalled && agent.skillManaged ? <Button size="sm" variant="ghost" disabled={locked} onClick={() => {
              confirmAction({
                title: uiText("移除配置"),
                description: uiText("移除 {{ui:0}} 的 Iterlay Skill 后，将停止自动安装。可随时重新安装。", [CODING_AGENT_NAMES[agent.id]]),
                action: uiText("移除配置"), destructive: true,
                onConfirm: () => void perform(`remove:${agent.id}`, () => getImageWorkbenchApi().removeAgentSkill(agent.id))
              });
            }}><Trash2 />{uiText("移除配置")}</Button> : null}
          </div>{feedbackFor(`maintenance:${agent.id}`)}{feedbackFor(`remove:${agent.id}`)}</div>)}
        </div>
      </details>
    </div>
  </div>;
}
