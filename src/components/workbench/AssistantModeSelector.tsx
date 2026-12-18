import { useId } from "react";
import { Trigger as SelectIconTrigger } from "@radix-ui/react-select";
import { MessageCircle, WandSparkles } from "lucide-react";
import { useUiText } from "@/i18n";
import type { AssistantMode } from "@shared/assistant-mode";
import { Select, SelectContent, SelectGroup, SelectItem, SelectValue } from "@/components/ui/select";

export function AssistantModeSelector({ value, disabled, onChange }: {
  value: AssistantMode; disabled: boolean; onChange: (mode: AssistantMode) => void;
}) {
  const uiText = useUiText();
  const valueId = useId();
  const label = uiText(value === "creative" ? "创作模式" : "普通模式");
  const ModeIcon = value === "creative" ? WandSparkles : MessageCircle;
  return <Select value={value} disabled={disabled} onValueChange={mode => { if (mode === "creative" || mode === "normal") onChange(mode); }}>
    <SelectIconTrigger className="create-chat-mode" aria-label={uiText("选择助手模式")} aria-describedby={valueId} title={label}>
      <ModeIcon size={18} strokeWidth={1.7} aria-hidden="true" data-mode-icon={value} />
      <span id={valueId} className="sr-only"><SelectValue>{label}</SelectValue></span>
    </SelectIconTrigger>
    <SelectContent side="top" align="start" sideOffset={8} className="create-chat-mode-menu">
      <SelectGroup>
        <SelectItem value="creative" textValue={uiText("创作模式")}>
          <span className="create-chat-mode-option"><WandSparkles size={16} strokeWidth={1.7} aria-hidden="true" /><span>{uiText("创作模式")}</span></span>
        </SelectItem>
        <SelectItem value="normal" textValue={uiText("普通模式")}>
          <span className="create-chat-mode-option"><MessageCircle size={16} strokeWidth={1.7} aria-hidden="true" /><span>{uiText("普通模式")}</span></span>
        </SelectItem>
      </SelectGroup>
    </SelectContent>
  </Select>;
}
