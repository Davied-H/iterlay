import { useState } from "react";
import { ArrowUpRight, Check, Copy, FolderOpen, Import } from "lucide-react";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { useUiLocale, useUiText } from "@/i18n";
import type { CodingAgentId } from "@shared/agent-integration";
import { AGENT_STARTER, buildAgentStarterPrompt, type AgentStarterMode } from "@shared/agent-starter";

const TASKS = [
  { id: "check", title: "检查准备情况", copy: "复制检查任务" },
  { id: "create", title: "生成第一张图", copy: "复制生成任务" },
  { id: "deliver", title: "导出示例素材", copy: "复制导出任务" }
] as const;

export function AgentStarterGuide({ disabled, defaultAgent, onCopy, copied, onImportBoard, onOpenBoards }: {
  disabled: boolean;
  defaultAgent: CodingAgentId;
  onCopy: (value: string, key: string) => Promise<void>;
  copied: string | null;
  onImportBoard?: () => void;
  onOpenBoards?: () => void;
}): React.ReactElement {
  const uiText = useUiText(), locale = useUiLocale();
  const [selectedAgent, setSelectedAgent] = useState<CodingAgentId | null>(null);
  const [mode, setMode] = useState<AgentStarterMode>("check");
  const preferredAgent = selectedAgent ?? defaultAgent;
  const agent = preferredAgent === "claude-code" ? "claude-code" : "codex";
  const language = locale === "en-US" ? "en" : "zh";
  const prompt = buildAgentStarterPrompt(agent, language, mode);
  const task = TASKS.find(item => item.id === mode)!;
  const copyKey = `starter:${agent}:${language}:${mode}`;
  const site = "https://davied-h.github.io/iterlay/";

  return <div className="agent-starter-guide">
    <div className="agent-starter-fields">
      <label><span>{uiText("使用的工具")}</span><NativeSelect aria-label={uiText("示例使用的工具")} disabled={disabled} value={agent}
        onChange={event => { if (event.target.value === "codex" || event.target.value === "claude-code") setSelectedAgent(event.target.value); }}>
        <option value="codex">Codex</option><option value="claude-code">Claude Code</option>
      </NativeSelect></label>
      <label><span>{uiText("示例任务")}</span><NativeSelect aria-label={uiText("示例任务")} disabled={disabled} value={mode}
        onChange={event => { if (TASKS.some(item => item.id === event.target.value)) setMode(event.target.value as AgentStarterMode); }}>
        {TASKS.map(item => <option value={item.id} key={item.id}>{uiText(item.title)}</option>)}
      </NativeSelect></label>
    </div>
    <p>{uiText(mode === "check" ? "检查配置和画板，不调用模型。" : mode === "create"
      ? "确认模型和费用后，生成并导出一张示例图片。" : "导入示例画板，使用已有图片导出素材。")}</p>
    {mode === "deliver" ? <div className="agent-starter-links">
      <a href={`${site}${AGENT_STARTER.archivePath}`} target="_blank" rel="noreferrer">{uiText("下载 FIELD 画板包")}<ArrowUpRight aria-hidden="true" /></a>
      {onImportBoard ? <Button type="button" size="sm" variant="outline" disabled={disabled} onClick={onImportBoard}><Import />{uiText("导入已下载的画板包")}</Button> : null}
    </div> : null}
    <div className="agent-starter-prompt-actions"><Button type="button" size="sm" disabled={disabled} aria-label={uiText(task.copy)}
      onClick={() => void onCopy(prompt, copyKey)}>{copied === copyKey ? <Check /> : <Copy />}{uiText(copied === copyKey ? "已复制" : task.copy)}</Button>
      <code>{agent === "codex" ? "$iterlay-cli" : "/iterlay-cli"}</code>
    </div>
    <details className="agent-starter-prompt"><summary>{uiText("查看完整任务")}</summary><pre>{prompt}</pre></details>
    <div className="agent-starter-links">
      {onOpenBoards ? <Button type="button" size="sm" variant="outline" disabled={disabled} onClick={onOpenBoards}><FolderOpen />{uiText("查看画板与结果")}</Button> : null}
      <a href={`${site}#/agents?lang=${language}`} target="_blank" rel="noreferrer">{uiText("查看完整教程")}<ArrowUpRight aria-hidden="true" /></a>
    </div>
  </div>;
}
