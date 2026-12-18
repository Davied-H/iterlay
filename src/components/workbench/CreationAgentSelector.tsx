import { useCallback, useEffect, useRef, useState } from "react";
import { Check, ChevronDown, Loader2, RefreshCw } from "lucide-react";
import { RiOpenaiFill } from "react-icons/ri";
import { SiClaudecode } from "react-icons/si";
import { useUiText } from "@/i18n";
import { getImageWorkbenchApi, hasImageWorkbenchApi } from "@/lib/image-workbench-api";
import { CREATION_AGENT_IDS, CREATION_AGENT_LABELS, type CreationAgentId, type CreationAgentModel, type CreationAgentStatus, type ExternalCreationAgentId } from "@shared/creation-agent";
import type { TextProviderConfig } from "@shared/types";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel,
  DropdownMenuSeparator, DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

export interface CreationAgentSelection {
  agent: CreationAgentId;
  model?: string;
  textProviderId?: string;
}
interface ModelCatalog { models: CreationAgentModel[]; loading: boolean; error: boolean }
type Catalogs = Partial<Record<ExternalCreationAgentId, ModelCatalog>>;

function AgentLogo({ agent }: { agent: CreationAgentId }): React.ReactElement {
  const props = { className: "creation-agent-logo", "data-agent-logo": agent, "aria-hidden": true as const };
  if (agent === "codex") return <RiOpenaiFill {...props} />;
  if (agent === "claude-code") return <SiClaudecode {...props} />;
  // Pi 官方标记：https://pi.dev/logo-auto.svg；保留原始几何，裁去外围留白。
  return <svg {...props} viewBox="160 160 480 480" fill="none">
    <path fill="#F09082" d="M165.29 165.29H517.36V400H400V282.65H165.29Z" />
    <path fill="#4D9ABF" d="M165.29 282.65H282.65V400H400V517.36H282.65V634.72H165.29Z" />
    <path fill="#F1BE58" d="M517.36 400H634.72V634.72H517.36Z" />
  </svg>;
}

export function CreationAgentSelector({ value, model, textProviders = [], textProviderId, statuses, busy, locked, loading, error, onSelect, onRefresh, onSettings }: {
  value: CreationAgentId;
  model?: string;
  textProviders?: TextProviderConfig[];
  textProviderId?: string;
  statuses: CreationAgentStatus[];
  busy: boolean;
  locked: boolean;
  loading: boolean;
  error?: string;
  onSelect: (selection: CreationAgentSelection) => void;
  onRefresh: () => void;
  onSettings: () => void;
}): React.ReactElement {
  const uiText = useUiText();
  const [catalogs, setCatalogs] = useState<Catalogs>({});
  const cache = useRef<Catalogs>({});
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const loadModels = useCallback(async (agent: ExternalCreationAgentId, force = false): Promise<void> => {
    const previous = cache.current[agent];
    if (previous && (!force || previous.loading)) return;
    const update = (catalog: ModelCatalog): void => {
      cache.current = { ...cache.current, [agent]: catalog };
      if (mounted.current) setCatalogs(cache.current);
    };
    update({ models: previous?.models ?? [], loading: true, error: false });
    try {
      const api = hasImageWorkbenchApi() ? getImageWorkbenchApi() : undefined;
      const models = api?.listCreationAgentModels ? await api.listCreationAgentModels(agent) : [];
      update({ models, loading: false, error: false });
    } catch { update({ models: previous?.models ?? [], loading: false, error: true }); }
  }, []);
  useEffect(() => { if (value !== "pi") void loadModels(value); }, [value, loadModels]);
  const selectedProvider = textProviders.find(provider => provider.id === textProviderId) ?? textProviders[0];
  const currentCatalog = value !== "pi" ? catalogs[value] : undefined;
  const defaultModel = currentCatalog?.models.find(item => item.isDefault);
  const label = value === "pi" ? selectedProvider?.model || selectedProvider?.name || uiText("配置对话模型")
    : currentCatalog?.models.find(item => item.id === model)?.label || model || defaultModel?.label || uiText("Agent 默认模型");
  const choose = (selection: CreationAgentSelection): void => {
    if (busy || (locked && selection.agent !== value)) return;
    onSelect(selection);
  };
  return <DropdownMenu>
    <DropdownMenuTrigger asChild>
      <button type="button" className="create-chat-model creation-agent-model-trigger" disabled={busy}
        aria-label={uiText("选择 Agent 和模型")} title={`${CREATION_AGENT_LABELS[value]} · ${label}`}>
        <AgentLogo agent={value} /><span>{label}</span><ChevronDown size={13} aria-hidden="true" />
      </button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="end" side="top" sideOffset={10} className="create-chat-model-menu creation-agent-menu">
      <DropdownMenuLabel>{uiText("执行 Agent")}</DropdownMenuLabel>
      <DropdownMenuGroup>
        {CREATION_AGENT_IDS.map(agent => {
          const available = agent === "pi" || statuses.some(status => status.id === agent && status.available);
          const differentAgentLocked = locked && agent !== value;
          const disabled = differentAgentLocked || (!available && agent !== value);
          const catalog = agent !== "pi" ? catalogs[agent] : undefined;
          const agentDefault = catalog?.models.find(item => item.isDefault);
          return <DropdownMenuSub key={agent} onOpenChange={open => { if (open && agent !== "pi") void loadModels(agent); }}>
            <DropdownMenuSubTrigger disabled={disabled} className="creation-agent-menu-row" title={differentAgentLocked ? uiText("此聊天已绑定 Agent，新建聊天可切换") : undefined}>
              <AgentLogo agent={agent} />
              <span className="creation-agent-menu-label"><span>{CREATION_AGENT_LABELS[agent]}</span>
                {differentAgentLocked || !available ? <small>{uiText(differentAgentLocked ? "新建聊天可切换 Agent" : loading ? "正在检测 Agent…" : "未检测到 CLI，请先安装并登录")}</small> : null}
              </span>
              {agent === value ? <Check className="creation-agent-menu-check" size={14} aria-hidden="true" /> : null}
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent className="create-chat-model-menu creation-agent-model-menu" collisionPadding={12}>
              <DropdownMenuLabel>{CREATION_AGENT_LABELS[agent]} · {uiText("对话模型")}</DropdownMenuLabel>
              <DropdownMenuGroup>
                {agent === "pi" ? <>
                  {textProviders.map(provider => <DropdownMenuItem key={provider.id} onSelect={() => choose({ agent, textProviderId: provider.id })} title={provider.model || provider.name}>
                    <span className="creation-agent-menu-label"><span>{provider.model || provider.name}</span>{provider.model ? <small>{provider.name}</small> : null}</span>
                    {value === "pi" && selectedProvider?.id === provider.id ? <Check size={14} aria-hidden="true" /> : null}
                  </DropdownMenuItem>)}
                  {!textProviders.length ? <p className="creation-agent-menu-notice" role="status">{uiText("尚未配置对话模型")}</p> : null}
                </> : <>
                  <DropdownMenuItem onSelect={() => choose({ agent })}>
                    <span className="creation-agent-menu-label"><span>{uiText("跟随 Agent 配置")}</span>{agentDefault ? <small>{agentDefault.label}</small> : null}</span>
                    {value === agent && !model ? <Check size={14} aria-hidden="true" /> : null}
                  </DropdownMenuItem>
                  {catalog?.loading ? <div className="creation-agent-menu-notice" role="status"><Loader2 size={14} className="animate-spin motion-reduce:animate-none" />{uiText("正在加载模型…")}</div> : null}
                  {catalog?.models.map(item => <DropdownMenuItem key={item.id} onSelect={() => choose({ agent, model: item.id })} title={item.description || item.label}>
                    <span className="creation-agent-menu-label"><span>{item.label}</span></span>
                    {item.isDefault ? <small className="creation-agent-model-default">{uiText("默认")}</small> : null}
                    {value === agent && model === item.id ? <Check size={14} aria-hidden="true" /> : null}
                  </DropdownMenuItem>)}
                  {catalog?.error ? <p className="creation-agent-menu-notice" role="alert">{uiText("模型目录加载失败，可重试或使用默认模型。")}</p>
                    : catalog && !catalog.loading && !catalog.models.length ? <p className="creation-agent-menu-notice" role="status">{uiText("此 Agent 暂未提供模型目录，将使用自身配置。")}</p> : null}
                </>}
              </DropdownMenuGroup>
              <DropdownMenuSeparator />
              {agent === "pi" ? <DropdownMenuItem onSelect={onSettings}>{uiText("管理模型")}</DropdownMenuItem>
                : <DropdownMenuItem disabled={catalog?.loading} onSelect={event => { event.preventDefault(); void loadModels(agent, true); }}><RefreshCw size={14} aria-hidden="true" />{uiText("刷新模型列表")}</DropdownMenuItem>}
            </DropdownMenuSubContent>
          </DropdownMenuSub>;
        })}
      </DropdownMenuGroup>
      <DropdownMenuSeparator />
      {error ? <p role="alert" className="creation-agent-menu-notice text-destructive">{error}</p> : null}
      <DropdownMenuItem disabled={loading} onSelect={event => { event.preventDefault(); onRefresh(); if (value !== "pi") void loadModels(value, true); }}>
        <RefreshCw size={14} aria-hidden="true" />{uiText(loading ? "正在检测 Agent…" : "重新检测 Agent")}
      </DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>;
}
