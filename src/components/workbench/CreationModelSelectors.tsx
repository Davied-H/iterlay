import { Check, ChevronDown, Image } from "lucide-react";
import type { ProviderConfig } from "@shared/types";
import { getProviderModels } from "@shared/provider-models";
import { useUiText } from "@/i18n";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";

export function CommonImageModelSelector({ providers, providerId, model, disabled, onSelect, onSettings }: {
  providers: ProviderConfig[]; providerId?: string; model?: string; disabled?: boolean;
  onSelect: (providerId: string, model: string) => void; onSettings: () => void;
}): React.ReactElement {
  const uiText = useUiText();
  const label = model || providers.find(provider => provider.id === providerId)?.model || uiText("配置生图模型");
  return <DropdownMenu>
    <DropdownMenuTrigger asChild><button type="button" disabled={disabled} className="create-chat-model create-chat-image-model" aria-label={uiText("通用生图模型")} title={`${uiText("通用生图模型")} · ${label}`}><Image size={14} /><span>{label}</span><ChevronDown size={13} /></button></DropdownMenuTrigger>
    <DropdownMenuContent align="end" side="top" sideOffset={10} className="create-chat-model-menu w-72 max-h-80 overflow-y-auto">
      <DropdownMenuLabel>{uiText("通用生图模型")}</DropdownMenuLabel>
      {providers.flatMap(provider => getProviderModels(provider).map(name => <DropdownMenuItem key={`${provider.id}:${name}`} onSelect={() => onSelect(provider.id, name)}>
        <span className="min-w-0 flex-1"><span className="block truncate">{name}</span><span className="block truncate text-xs text-muted-foreground">{provider.name}</span></span>
        {provider.id === providerId && name === label ? <Check size={14} /> : null}
      </DropdownMenuItem>))}
      <DropdownMenuSeparator /><DropdownMenuItem onSelect={onSettings}>{uiText("管理模型")}</DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>;
}
