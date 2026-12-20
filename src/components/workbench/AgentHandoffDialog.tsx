import { useState } from "react";
import { ArrowUpRight, Bot, Check, Clapperboard, Lightbulb, Loader2, Palette, WandSparkles } from "lucide-react";
import { RiOpenaiFill } from "react-icons/ri";
import { SiClaudecode } from "react-icons/si";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useUiText } from "@/i18n";
import type { AgentHandoffInput } from "@shared/agent-workflow";

type Agent = NonNullable<AgentHandoffInput["agent"]>;
export type ContinueInAgent = (agent: Agent, instruction?: string) => Promise<boolean>;

export function AgentHandoffDialog({ boardName, busy, onContinue }: {
  boardName: string | null;
  busy: boolean;
  onContinue: ContinueInAgent;
}): React.ReactElement {
  const uiText = useUiText();
  const [open, setOpen] = useState(false);
  const [agent, setAgent] = useState<Agent>();
  const [draft, setDraft] = useState("");
  const agents = [
    { id: "codex", name: "Codex", icon: RiOpenaiFill, hint: uiText("打开草稿，确认后发送") },
    { id: "claude-code", name: "Claude Code", icon: SiClaudecode, hint: uiText("在终端中直接启动") }
  ] as const;
  const presets = [
    { icon: Palette, label: uiText("分析风格"), text: uiText("分析画面的配色、光线、构图和材质，提炼出一组可复用的风格关键词。") },
    { icon: WandSparkles, label: uiText("优化提示词"), text: uiText("保留原有主体和风格，补充构图、光线和细节，写一版可直接使用的提示词，暂不生成。") },
    { icon: Lightbulb, label: uiText("延展创意"), text: uiText("围绕当前主题提出三个不同的创意方向，分别说明视觉重点和适用场景，先给方案。") },
    { icon: Clapperboard, label: uiText("视频分镜"), text: uiText("把当前创意写成一个 15 秒的视频分镜脚本，列出每个镜头的时长、画面和运镜，暂不生成视频。") }
  ];
  const selected = agents.find(item => item.id === agent);
  async function submit(): Promise<void> {
    if (!agent || busy) return;
    if (await onContinue(agent, draft.trim() || undefined)) {
      setOpen(false);
      setDraft("");
    }
  }

  return (
    <Dialog open={open} onOpenChange={next => { if (!busy) setOpen(next); }}>
      <Tooltip>
        <TooltipTrigger asChild>
          <DialogTrigger asChild>
            <Button variant="ghost" size="icon" className="h-8 w-8 data-[state=open]:bg-accent" disabled={busy} aria-busy={busy} aria-label={uiText("在 Agent 中继续")}>
              {busy ? <Loader2 aria-hidden className="h-4 w-4 animate-spin motion-reduce:animate-none" /> : <Bot aria-hidden className="h-4 w-4" />}
            </Button>
          </DialogTrigger>
        </TooltipTrigger>
        <TooltipContent>{uiText("在 Agent 中继续")}</TooltipContent>
      </Tooltip>
      <DialogContent className="max-h-[90dvh] w-[calc(100%-2rem)] max-w-[540px] overflow-y-auto rounded-2xl" overlayClassName="bg-black/30" hideClose={busy}>
        <div className="min-w-0 pr-8">
          <DialogTitle>{uiText("在 Agent 中继续")}</DialogTitle>
          <DialogDescription className="mt-1 truncate text-xs" title={boardName ?? undefined}>
            {uiText("当前画板")} · {boardName ?? uiText("画板")}
          </DialogDescription>
        </div>
        <RadioGroup aria-label={uiText("选择 Agent")} value={agent ?? ""} disabled={busy}
          onValueChange={value => { if (value === "codex" || value === "claude-code") setAgent(value); }}
          className="grid grid-cols-2 gap-3 max-[420px]:grid-cols-1">
          {agents.map(({ id, name, icon: Icon, hint }) => (
            <RadioGroupItem key={id} value={id} aria-label={name}
              className="group rounded-xl border border-border bg-background p-3 text-left transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring data-[state=checked]:border-foreground/65 data-[state=checked]:bg-muted/60">
              <span className="flex items-center gap-2 text-sm font-semibold">
                <Icon aria-hidden className={id === "codex" ? "size-5" : "size-5 text-[#d97757]"} />
                {name}
                <span className="ml-auto grid size-4 place-items-center rounded-full border border-input group-data-[state=checked]:border-primary group-data-[state=checked]:bg-primary">
                  {agent === id && <Check aria-hidden className="size-3 text-primary-foreground" />}
                </span>
              </span>
              <span className="mt-2 block text-xs text-muted-foreground">{hint}</span>
            </RadioGroupItem>
          ))}
        </RadioGroup>
        <div className="grid min-w-0 gap-2.5">
          <span className="text-xs font-medium">{uiText("常用提示词")}</span>
          <div className="flex flex-wrap gap-1.5">
            {presets.map(({ icon: Icon, label, text }) => (
              <Button key={label} variant={draft === text ? "secondary" : "outline"} size="sm" className="gap-1.5 rounded-full"
                disabled={busy} onClick={() => setDraft(text)} title={text}>
                <Icon aria-hidden className="size-3.5" />{label}
              </Button>
            ))}
          </div>
          <Textarea aria-label={uiText("提示词")} value={draft} onChange={event => setDraft(event.target.value)}
            disabled={busy} className="min-h-24 rounded-xl p-3 text-[13px] leading-6"
            placeholder={uiText("输入任务，或留空仅带上画板和选中的图片")} />
        </div>
        <div className="flex justify-end gap-2">
          <DialogClose asChild><Button variant="ghost" disabled={busy}>{uiText("取消")}</Button></DialogClose>
          <Button disabled={busy || !selected} onClick={() => void submit()}>
            {selected ? uiText("打开 {{ui:0}}", [selected.name]) : uiText("选择 Agent")}
            {busy ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" /> : <ArrowUpRight className="size-4" />}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
