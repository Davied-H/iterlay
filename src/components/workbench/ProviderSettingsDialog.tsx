import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { ONLINE_SHARING_AVAILABLE } from "@shared/sharing-availability";
import { SharingBackendSettings } from "./settings/SharingBackendSettings";
import { SettingsNavigation, useSystemSettingsPages, type BoardSettingsPage, type SystemSettingsPage } from "./settings/SettingsNavigation";
import { Skeleton } from "@/components/ui/skeleton";
import { SettingsPageHeader } from "./settings/SettingsPrimitives";
import appIconDefault from "@/assets/app-icon-default.png";
import appIconMascot from "@/assets/app-icon-mascot.png";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { useUiText } from "@/i18n";
import { AiModelsSettings, type AiModelsSettingsHandle } from "./settings/AiModelsSettings";

import { ScrollArea } from "@/components/ui/scroll-area";
import { SegmentedControlIndicator } from "@/components/ui/segmented-control-indicator";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useUpdateCenter } from "@/components/update/update-context";
import { AppIconPickerDialog } from "@/components/workbench/AppIconPickerDialog";
import { MemoryManagerDialog } from "@/components/workbench/MemoryManagerDialog";
import { GenerateActionButton } from "@/components/workbench/PromptDock";
import { CodingAgentSettings } from "@/components/workbench/settings/CodingAgentSettings";
import { PiAgentSettingsPanel } from "@/components/workbench/settings/PiAgentSettingsPanel";
import { useI18n } from "@/i18n";
import { ASSISTANT_WIDTHS, setAssistantWidth, useAssistantWidth, type AssistantWidth } from "@/lib/assistant-width";
import { getImageWorkbenchApi, getWorkbenchErrorMessage } from "@/lib/image-workbench-api";
import { cn } from "@/lib/utils";
import type {
  AppIconPreference,
  AssistantIntentSuggestionCount,
  AssistantMemoryStats,
  AssistantSkillDetail,
  AssistantSkillSummary,
  CustomAppIcon,
  GenerateButtonStyle,
  PiAgentResourceInventory
} from "@shared/types";
import {
  BellRing,
  Check,
  Eye,
  FolderOpen,
  Languages,
  Loader2,
  RotateCcw,
  Settings2,
  Trash2
} from "lucide-react";
import { useEffect,  useId, useRef, useState } from "react";
import {
  AppIconChoice,
  ChoiceGrid,
  LANGUAGE_OPTIONS,
  readFileAsDataUrl,
  SettingRow,
  SETTINGS_OPTION_SELECTED_CLASS,
  SettingsGroup,
  THEME_OPTIONS,
  type NotificationTestState,
  type ProviderSettingsDialogProps,
  type Section
} from "./settings/provider-settings-components";
export { addVideoProviderModel, makeVideoProviderModelDefault, removeVideoProviderModel, videoProviderModels } from "./settings/provider-settings-components";


export function ProviderSettingsDialog({
  open,
  onOpenChange,
  entryPoint = "default",
  onImportStarterBoard,
  onOpenStarterBoards,
  providers,
  activeProviderId,
  textProviders,
  activeTextProviderId,
  videoProviders,
  activeVideoProviderId,
  providerKeyStatus,
  bridgeError,
  language,
  onLanguageChange,
  theme,
  onThemeChange,
  promptDockAutoCollapse,
  onPromptDockAutoCollapseChange,
  advancedVideoModesEnabled,
  onAdvancedVideoModesEnabledChange,
  canvasThumbnailPreview,
  onCanvasThumbnailPreviewChange,
  canvasMinimapVisible,
  boardCommentsEnabled,
  onBoardCommentsEnabledChange,
  boardGalleryEnabled,
  onBoardGalleryEnabledChange,
  onCanvasMinimapVisibleChange,
  canvasImageToolbarOnHover,
  onCanvasImageToolbarOnHoverChange,
  canvasRelationshipHoverHighlight,
  onCanvasRelationshipHoverHighlightChange,
  wechatStickerExportEnabled,
  onWechatStickerExportEnabledChange,
  onlineImageSharingEnabled,
  onOnlineImageSharingEnabledChange,
  copyImageFormat,
  onCopyImageFormatChange,
  boardSmartSuggestionsEnabled,
  onBoardSmartSuggestionsEnabledChange,
  boardAssistantEnabled,
  onBoardAssistantEnabledChange,
  boardAssistantAgentModeEnabled,
  boardAssistantAgentModeAvailable,
  boardAssistantAgentModeModel,
  onBoardAssistantAgentModeEnabledChange,
  piAgentBuiltinTools,
  onPiAgentBuiltinToolsChange,
  piAgentIterlayTools,
  onPiAgentIterlayToolsChange,
  piAgentSkillPaths,
  onPiAgentSkillPathsChange,
  piAgentExtensionPaths,
  onPiAgentExtensionPathsChange,
  piAgentCustomSkillPaths,
  onPiAgentCustomSkillPathsChange,
  piAgentCustomExtensionPaths,
  onPiAgentCustomExtensionPathsChange,
  piAgentWebSearchMaxResults,
  onPiAgentWebSearchMaxResultsChange,
  boardAssistantAwarenessEnabled,
  onBoardAssistantAwarenessEnabledChange,
  boardAssistantIntentSuggestionsEnabled,
  onBoardAssistantIntentSuggestionsEnabledChange,
  boardAssistantIntentSuggestionCount,
  onBoardAssistantIntentSuggestionCountChange,
  editSmartSuggestionsEnabled,
  editSmartSuggestionsAvailable,
  onEditSmartSuggestionsEnabledChange,
  memoryEnabled,
  onMemoryEnabledChange,
  memoryUsageLevel,
  onMemoryUsageLevelChange,
  editInfoMode,
  onEditInfoModeChange,
  imageDoubleClickAction,
  onImageDoubleClickActionChange,
  versionSeparationMode,
  onVersionSeparationModeChange,
  generateButtonStyle,
  onGenerateButtonStyleChange,
  downloadDirectory,
  onDownloadDirectoryChange,
  onSaved
}: ProviderSettingsDialogProps): React.ReactElement {
  const uiText = useUiText();

  const { t, locale } = useI18n();
  const segmentedControlId = useId();
  const themePointerOrigin = useRef<{ x: number; y: number } | undefined>(undefined);
  const assistantWidth = useAssistantWidth();
  const updateCenter = useUpdateCenter();
  const [section, setSection] = useState<Section>("board");
  const [boardPage, setBoardPage] = useState<BoardSettingsPage>("生成与输入");
  const [systemPage, setSystemPage] = useState<SystemSettingsPage>("appearance");
  const systemPages = useSystemSettingsPages();
  const [memoryStats, setMemoryStats] = useState<AssistantMemoryStats | null>(null);
  const [memoryError, setMemoryError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<"cache" | "memory" | null>(null);
  const confirmationTrigger = useRef<HTMLButtonElement | null>(null);
  const [clearingMemory, setClearingMemory] = useState(false);
  const [memoryManagerOpen, setMemoryManagerOpen] = useState(false);
  const [directoryDraft, setDirectoryDraft] = useState(downloadDirectory);
  const [savingDirectory, setSavingDirectory] = useState(false);
  const [directoryError, setDirectoryError] = useState<string | null>(null);
  const [clearingCache, setClearingCache] = useState(false);
  const [cacheClearResult, setCacheClearResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [changingUpdateChannel, setChangingUpdateChannel] = useState(false);
  const [notificationTesting, setNotificationTesting] = useState(false);
  const [notificationTestResult, setNotificationTestResult] = useState<NotificationTestState>(null);
  const [appIcon, setAppIcon] = useState<AppIconPreference>("default");
  const [customAppIcons, setCustomAppIcons] = useState<CustomAppIcon[]>([]);
  const [pendingAppIcon, setPendingAppIcon] = useState<AppIconPreference | null>(null);
  const [appIconAction, setAppIconAction] = useState<"upload" | `delete:${string}` | null>(null);
  const [appIconPickerOpen, setAppIconPickerOpen] = useState(false);
  const [appIconError, setAppIconError] = useState<string | null>(null);
  const [dialogPortalContainer, setDialogPortalContainer] = useState<HTMLDivElement | null>(null);
  const [piAgentResources, setPiAgentResources] = useState<PiAgentResourceInventory | null>(null);
  const [piAgentResourceError, setPiAgentResourceError] = useState<string | null>(null);
  const [assistantSkills, setAssistantSkills] = useState<AssistantSkillSummary[]>([]);
  const [assistantSkillEditor, setAssistantSkillEditor] = useState<AssistantSkillDetail | null>(null);
  const [assistantSkillDraft, setAssistantSkillDraft] = useState("");
  const [assistantSkillBusy, setAssistantSkillBusy] = useState(false);
  const [assistantSkillError, setAssistantSkillError] = useState<string | null>(null);
  const [contentReady, setContentReady] = useState(false);
  const modelSettingsRef = useRef<AiModelsSettingsHandle>(null);
  const settingsPanelId = useId();
  const dialogOpenRef = useRef(false);

  useEffect(() => {
    if (!open) {
      setContentReady(false);
      return;
    }
    let contentFrameId = 0;
    const shellFrameId = window.requestAnimationFrame(() => {
      contentFrameId = window.requestAnimationFrame(() => setContentReady(true));
    });
    return () => {
      window.cancelAnimationFrame(shellFrameId);
      if (contentFrameId) window.cancelAnimationFrame(contentFrameId);
    };
  }, [open]);

  // 每次打开都以外部最新状态为准重新播种草稿。
  useEffect(() => {
    if (!open) {
      dialogOpenRef.current = false;
      return;
    }
    if (dialogOpenRef.current) return;
    dialogOpenRef.current = true;
    setSection(entryPoint === "assistant-permissions" ? "pi-agent" : entryPoint === "coding-agent" ? "agent" : entryPoint === "default" ? "board" : "provider");
    setDirectoryDraft(downloadDirectory);
    setDirectoryError(null);
    setCacheClearResult(null);
    setMemoryError(null);
    setMemoryStats(null);
    setConfirmation(null);
    setNotificationTestResult(null);
    setAppIconError(null);
    if (!bridgeError) {
      void getImageWorkbenchApi().getSettings().then((settings) => {
        const currentDirectory = settings.downloadDirectory ?? "";
        setDirectoryDraft(currentDirectory);
        setAppIcon(settings.appIcon ?? "default");
        setCustomAppIcons(settings.customAppIcons ?? []);
        onDownloadDirectoryChange(currentDirectory);
      }).catch(() => undefined);
    }
  }, [
    open,
    entryPoint,
    providers,
    activeProviderId,
    textProviders,
    activeTextProviderId,
    videoProviders,
    activeVideoProviderId,
    bridgeError,
    downloadDirectory,
    onDownloadDirectoryChange
  ]);


  useEffect(() => {
    if (!open || bridgeError || section !== "pi-agent") return;
    let disposed = false;
    setPiAgentResourceError(null);
    void getImageWorkbenchApi().getPiAgentResources()
      .then((inventory) => {
        if (!disposed) setPiAgentResources(inventory);
      })
      .catch((error) => {
        if (!disposed) setPiAgentResourceError(getWorkbenchErrorMessage(error, "无法读取助手工具与技能。"));
      });
    void getImageWorkbenchApi().listAssistantSkills()
      .then((skills) => {
        if (!disposed) setAssistantSkills(skills);
      })
      .catch((error) => {
        if (!disposed) setPiAgentResourceError(getWorkbenchErrorMessage(error, "无法读取内置助手 Skill。"));
      });
    return () => {
      disposed = true;
    };
  }, [bridgeError, open, section]);

  async function openAssistantSkillEditor(id: string): Promise<void> {
    setAssistantSkillBusy(true);
    setAssistantSkillError(null);
    try {
      const detail = await getImageWorkbenchApi().getAssistantSkill(id);
      setAssistantSkillEditor(detail);
      setAssistantSkillDraft(detail.content);
    } catch (error) {
      setAssistantSkillError(getWorkbenchErrorMessage(error, "无法读取助手 Skill。"));
    } finally {
      setAssistantSkillBusy(false);
    }
  }

  async function saveAssistantSkill(): Promise<void> {
    if (!assistantSkillEditor) return;
    setAssistantSkillBusy(true);
    setAssistantSkillError(null);
    try {
      const detail = await getImageWorkbenchApi().saveAssistantSkill(
        assistantSkillEditor.id,
        assistantSkillDraft
      );
      setAssistantSkillEditor(detail);
      setAssistantSkillDraft(detail.content);
      setAssistantSkills(await getImageWorkbenchApi().listAssistantSkills());
    } catch (error) {
      setAssistantSkillError(getWorkbenchErrorMessage(error, "无法保存助手 Skill。"));
    } finally {
      setAssistantSkillBusy(false);
    }
  }

  async function resetAssistantSkill(): Promise<void> {
    if (!assistantSkillEditor) return;
    setAssistantSkillBusy(true);
    setAssistantSkillError(null);
    try {
      const detail = await getImageWorkbenchApi().resetAssistantSkill(assistantSkillEditor.id);
      setAssistantSkillEditor(detail);
      setAssistantSkillDraft(detail.content);
      setAssistantSkills(await getImageWorkbenchApi().listAssistantSkills());
    } catch (error) {
      setAssistantSkillError(getWorkbenchErrorMessage(error, "无法重置助手 Skill。"));
    } finally {
      setAssistantSkillBusy(false);
    }
  }

  async function chooseDirectory(): Promise<void> {
    setSavingDirectory(true);
    setDirectoryError(null);
    try {
      const result = await getImageWorkbenchApi().chooseDownloadDirectory();
      if (!result.ok || !result.path) return;
      setDirectoryDraft(result.path);
      onDownloadDirectoryChange(result.path);
    } catch (error) {
      setDirectoryError(getWorkbenchErrorMessage(error, "无法选择下载目录。"));
    } finally {
      setSavingDirectory(false);
    }
  }

  async function applyDirectory(): Promise<void> {
    setSavingDirectory(true);
    setDirectoryError(null);
    try {
      const result = await getImageWorkbenchApi().setDownloadDirectory(directoryDraft);
      if (!result.ok || !result.path) throw new Error(uiText("无法保存下载目录。"));
      setDirectoryDraft(result.path);
      onDownloadDirectoryChange(result.path);
    } catch (error) {
      setDirectoryError(getWorkbenchErrorMessage(error, "无法保存下载目录。"));
    } finally {
      setSavingDirectory(false);
    }
  }

  async function clearAppCache(): Promise<void> {
    setClearingCache(true);
    setCacheClearResult(null);
    try {
      const result = await getImageWorkbenchApi().clearAppCache();
      if (!result.ok) throw new Error(t("settings.clearCache.error"));
      setCacheClearResult({ ok: true, message: t("settings.clearCache.success") });
    } catch (error) {
      setCacheClearResult({ ok: false, message: getWorkbenchErrorMessage(error, t("settings.clearCache.error")) });
    } finally {
      setClearingCache(false);
    }
  }

  async function testSystemNotification(): Promise<void> {
    setNotificationTesting(true);
    setNotificationTestResult(null);
    try {
      const result = await getImageWorkbenchApi().testSystemNotification();
      if (result.status === "delivered") {
        setNotificationTestResult({
          ok: true,
          message: "系统已接收测试通知。未看到横幅时，请检查系统通知权限、横幅样式和专注模式。"
        });
      } else if (result.status === "requested") {
        setNotificationTestResult({
          ok: false,
          message: "通知请求已提交，但系统没有返回投递状态。请打开系统设置检查 Iterlay 通知权限。"
        });
      } else {
        setNotificationTestResult({
          ok: false,
          message: result.message || (result.status === "unsupported"
            ? "当前系统不支持桌面通知。"
            : "系统通知投递失败。")
        });
      }
    } catch (error) {
      setNotificationTestResult({
        ok: false,
        message: getWorkbenchErrorMessage(error, "无法发送测试通知。")
      });
    } finally {
      setNotificationTesting(false);
    }
  }

  async function openNotificationSettings(): Promise<void> {
    try {
      const result = await getImageWorkbenchApi().openSystemNotificationSettings();
      if (!result.ok) {
        setNotificationTestResult({ ok: false, message: "当前系统无法直接打开通知设置。" });
      }
    } catch (error) {
      setNotificationTestResult({
        ok: false,
        message: getWorkbenchErrorMessage(error, "无法打开系统通知设置。")
      });
    }
  }

  async function changeAppIcon(next: AppIconPreference): Promise<void> {
    if (next === appIcon || pendingAppIcon) return;
    setPendingAppIcon(next);
    setAppIconError(null);
    try {
      const result = await getImageWorkbenchApi().setAppIcon(next);
      setAppIcon(result.appIcon);
    } catch (error) {
      setAppIconError(getWorkbenchErrorMessage(error, "无法切换应用图标。"));
    } finally {
      setPendingAppIcon(null);
    }
  }

  async function uploadAppIcon(file: File): Promise<void> {
    if (pendingAppIcon || appIconAction) return;
    setAppIconAction("upload");
    setAppIconError(null);
    try {
      const dataUrl = await readFileAsDataUrl(file);
      const result = await getImageWorkbenchApi().uploadAppIcon({ name: file.name, dataUrl });
      setAppIcon(result.appIcon);
      setCustomAppIcons(result.customAppIcons);
    } catch (error) {
      setAppIconError(getWorkbenchErrorMessage(error, "无法上传伙伴头像。"));
    } finally {
      setAppIconAction(null);
    }
  }

  async function deleteAppIcon(id: string): Promise<void> {
    if (pendingAppIcon || appIconAction) return;
    setAppIconAction(`delete:${id}`);
    setAppIconError(null);
    try {
      const result = await getImageWorkbenchApi().deleteAppIcon(id);
      setAppIcon(result.appIcon);
      setCustomAppIcons(result.customAppIcons);
    } catch (error) {
      setAppIconError(getWorkbenchErrorMessage(error, "无法删除伙伴头像。"));
    } finally {
      setAppIconAction(null);
    }
  }

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    let api: ReturnType<typeof getImageWorkbenchApi>;
    try {
      api = getImageWorkbenchApi();
    } catch (error) {
      setMemoryError(getWorkbenchErrorMessage(error, uiText("无法读取助手记忆。")));
      return;
    }
    void api.getMemoryStats()
      .then((stats) => {
        if (!cancelled) setMemoryStats(stats);
      })
      .catch((error: unknown) => {
        if (!cancelled) setMemoryError(getWorkbenchErrorMessage(error, uiText("无法读取助手记忆。")));
      });
    return () => {
      cancelled = true;
    };
  }, [open, uiText]);

  useEffect(() => {
    if (!open) setMemoryManagerOpen(false);
  }, [open]);

  async function clearAssistantMemory(): Promise<void> {
    setClearingMemory(true);
    setMemoryError(null);
    try {
      const result = await getImageWorkbenchApi().clearMemory();
      if (!result.ok) throw new Error(uiText("无法清除助手记忆。"));
      setMemoryStats({ eventCount: 0, activeMemoryCount: 0, candidateMemoryCount: 0 });
    } catch (error) {
      setMemoryError(getWorkbenchErrorMessage(error, uiText("无法清除助手记忆。")));
    } finally {
      setClearingMemory(false);
    }
  }

  function requestSection(next: Section, activatePage?: () => void): void {
    if (next === section && !activatePage) return;
    const activate = () => {
      activatePage?.();
      setSection(next);
    };
    if (section === "provider" && modelSettingsRef.current) modelSettingsRef.current.requestLeave(activate);
    else activate();
  }
  function requestOpenChange(next: boolean): void {
    if (!next && section === "provider" && modelSettingsRef.current) modelSettingsRef.current.requestLeave(() => onOpenChange(false));
    else onOpenChange(next);
  }

  const PageContainer = section === "pi-agent" || section === "agent" ? "div" : ScrollArea;

  const pageTitle = {
    board: uiText(boardPage),
    provider: uiText("模型与服务"),
    ai: uiText("创作助手"),
    "pi-agent": uiText("助手能力"),
    agent: uiText("Coding Agent"),
    system: systemPages[systemPage].label
  }[section];

  return (
    <Dialog open={open} onOpenChange={requestOpenChange}>
      <DialogContent
        ref={setDialogPortalContainer}
        onOpenAutoFocus={(event) => {
          if (!(event.target instanceof HTMLElement)) return;
          event.preventDefault();
          const currentPage = event.target.querySelector<HTMLElement>('.settings-navigation [aria-current="page"]');
          (currentPage ?? event.target).focus();
        }}
        overlayClassName="bg-black/35 data-[state=open]:duration-150 dark:bg-black/65"
        className="workbench-settings-dialog max-w-none gap-0 overflow-hidden border p-0 outline-none data-[state=open]:duration-150 data-[state=open]:zoom-in-95"
        data-section={section}
      >
        <DialogTitle className="sr-only">{t("settings.title")}</DialogTitle>
        <DialogDescription className="sr-only">{t("settings.categories")}</DialogDescription>
        <div className="settings-frame">
          <aside className="settings-sidebar">
            <div className="settings-sidebar-heading" aria-hidden="true">
              <Settings2 />
              <span>{t("settings.title")}</span>
            </div>
            <SettingsNavigation
              section={section}
              boardPage={boardPage}
              systemPage={systemPage}
              panelId={settingsPanelId}
              onSection={requestSection}
              onBoardPage={(page) => requestSection("board", () => setBoardPage(page))}
              onSystemPage={(page) => requestSection("system", () => setSystemPage(page))}
            />
          </aside>

          <section className="settings-workspace" id={settingsPanelId} tabIndex={-1} aria-label={pageTitle} aria-busy={!contentReady}>
            <div className="settings-content-panel">
            {!contentReady ? (
              <div className="settings-loading" aria-hidden="true">
                <Skeleton className="h-6 w-36" />
                <Skeleton className="h-20 w-full" />
                <Skeleton className="h-20 w-full" />
              </div>
            ) : section === "provider" ? (
              <AiModelsSettings
                ref={modelSettingsRef}
                embedded
                entryPoint={entryPoint}
                providers={providers}
                activeProviderId={activeProviderId}
                textProviders={textProviders}
                activeTextProviderId={activeTextProviderId}
                videoProviders={videoProviders}
                activeVideoProviderId={activeVideoProviderId}
                providerKeyStatus={providerKeyStatus}
                bridgeError={bridgeError}
                onSaved={onSaved}
                portalContainer={dialogPortalContainer}
              />
            ) : (
              <>
                {section !== "pi-agent" && section !== "agent" ? <SettingsPageHeader
                  title={pageTitle}
                  description={section === "ai" ? uiText("管理助手的交互方式、编辑建议和本地记忆。") : undefined}
                /> : null}
                <PageContainer key={section === "board" ? boardPage : section === "system" ? systemPage : section} className={cn("min-h-0 flex-1", (section === "pi-agent" || section === "agent") && "flex flex-col overflow-hidden")}>
                  <div className={cn(
                    "flex w-full flex-col",
                    section === "pi-agent" || section === "agent" ? "flex min-h-0 flex-1 flex-col overflow-hidden" : "settings-page-body"
                  )}>
                  {section === "pi-agent" ? (
                  <PiAgentSettingsPanel
                  key={entryPoint}
                  initialTab={entryPoint === "assistant-permissions" ? "permissions" : undefined}
                    available={boardAssistantAgentModeAvailable}
                    enabled={boardAssistantAgentModeEnabled}
                    model={boardAssistantAgentModeModel}
                    inventory={piAgentResources}
                    resourceError={piAgentResourceError}
                    assistantSkills={assistantSkills}
                    builtinTools={piAgentBuiltinTools}
                    iterlayTools={piAgentIterlayTools}
                    skillPaths={piAgentSkillPaths}
                    extensionPaths={piAgentExtensionPaths}
                    customSkillPaths={piAgentCustomSkillPaths}
                    customExtensionPaths={piAgentCustomExtensionPaths}
                    webSearchMaxResults={piAgentWebSearchMaxResults}
                    onEnabledChange={onBoardAssistantAgentModeEnabledChange}
                    onConfigureModel={() => requestSection("provider")}
                    onBuiltinToolsChange={onPiAgentBuiltinToolsChange}
                    onIterlayToolsChange={onPiAgentIterlayToolsChange}
                    onSkillPathsChange={onPiAgentSkillPathsChange}
                    onExtensionPathsChange={onPiAgentExtensionPathsChange}
                    onCustomSkillPathsChange={onPiAgentCustomSkillPathsChange}
                    onCustomExtensionPathsChange={onPiAgentCustomExtensionPathsChange}
                    onWebSearchMaxResultsChange={onPiAgentWebSearchMaxResultsChange}
                    onRefresh={() => void Promise.all([getImageWorkbenchApi().getPiAgentResources(), getImageWorkbenchApi().listAssistantSkills()])
                      .then(([resources, skills]) => { setPiAgentResources(resources); setAssistantSkills(skills); setPiAgentResourceError(null); })
                      .catch((error) => setPiAgentResourceError(getWorkbenchErrorMessage(error, "无法刷新资源。")))}
                    onEditAssistantSkill={(id) => void openAssistantSkillEditor(id)}
                  />
                  ) : section === "agent" ? (
                  <CodingAgentSettings
                    disabled={Boolean(bridgeError)}
                    providerReady={Boolean(providerKeyStatus[activeProviderId])}
                    onOpenModels={() => requestSection("provider")}
                    onImportBoard={onImportStarterBoard ? () => { onOpenChange(false); onImportStarterBoard(); } : undefined}
                    onOpenBoards={onOpenStarterBoards ? () => { onOpenChange(false); onOpenStarterBoards(); } : undefined}
                  />
                  ) : section === "system" ? (
                  <>
                  {systemPage === "appearance" ? <SettingsGroup title={t("settings.appearance")} hideHeading>
                    <SettingRow
                      stackControlOnNarrow
                      title={t("settings.language.title")}
                      description={<span className="block min-h-10">{t("settings.language.description")}</span>}
                      control={
                        <RadioGroup className="settings-segmented-control" orientation="horizontal" aria-label={t("settings.language.groupLabel")} value={language} onValueChange={(value) => {
                          const option = LANGUAGE_OPTIONS.find((item) => item.value === value);
                          if (option) onLanguageChange(option.value);
                        }}>
                          {LANGUAGE_OPTIONS.map((option) => {
                            const active = language === option.value;
                            return (
                              <RadioGroupItem
                                key={option.value}
                                value={option.value}
                                className={cn(
                                  "relative isolate flex h-8 items-center justify-center whitespace-nowrap rounded-md px-2.5 text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                                  active
                                    ? "text-foreground"
                                    : "text-muted-foreground hover:bg-background/50 hover:text-foreground"
                                )}
                              >
                                {active ? <SegmentedControlIndicator layoutId={`settings-language-${segmentedControlId}`} className="rounded bg-card shadow-sm" /> : null}
                                <span className="relative z-10 inline-flex items-center gap-1.5">
                                  {option.value === "system" ? <Languages className="h-3.5 w-3.5 shrink-0" aria-hidden /> : null}
                                  <span>{t(option.label)}</span>
                                </span>
                              </RadioGroupItem>
                            );
                          })}
                        </RadioGroup>
                      }
                    />
                    <SettingRow
                      stackControlOnNarrow
                      title={t("settings.theme.title")}
                      description={t("settings.theme.description")}
                      control={
                        <RadioGroup className="settings-segmented-control" orientation="horizontal" aria-label={t("settings.theme.groupLabel")} value={theme} onValueChange={(value) => {
                          const option = THEME_OPTIONS.find((item) => item.value === value);
                          if (option) onThemeChange(option.value, themePointerOrigin.current);
                          themePointerOrigin.current = undefined;
                        }}>
                          {THEME_OPTIONS.map((option) => {
                            const active = theme === option.value;
                            return (
                              <RadioGroupItem
                                key={option.value}
                                value={option.value}
                                onClick={(event) => {
                                  themePointerOrigin.current = event.detail ? { x: event.clientX, y: event.clientY } : undefined;
                                }}
                                className={cn(
                                  "relative isolate flex h-8 items-center rounded-md px-2.5 text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                                  active
                                    ? "text-foreground"
                                    : "text-muted-foreground hover:bg-background/50 hover:text-foreground"
                                )}
                              >
                                {active ? <SegmentedControlIndicator layoutId={`settings-theme-${segmentedControlId}`} className="rounded bg-card shadow-sm" /> : null}
                                <span className="relative z-10 inline-flex items-center gap-1.5">
                                  <option.icon className="h-3.5 w-3.5 shrink-0" aria-hidden />
                                  <span>{t(option.label)}</span>
                                </span>
                              </RadioGroupItem>
                            );
                          })}
                        </RadioGroup>
                      }
                    />
                    <SettingRow
                      title={t("settings.assistantWidth.title")}
                      description={t("settings.assistantWidth.description")}
                      control={
                        <NativeSelect
                          aria-label={t("settings.assistantWidth.title")}
                          value={assistantWidth}
                          onChange={(event) => setAssistantWidth(event.target.value as AssistantWidth)}
                        >
                          {(Object.keys(ASSISTANT_WIDTHS) as AssistantWidth[]).map((size) => (
                            <option key={size} value={size}>{t(`settings.assistantWidth.${size}`)} · {ASSISTANT_WIDTHS[size]}px</option>
                          ))}
                        </NativeSelect>
                      }
                    />
                    <SettingRow title={t("settings.appIcon.title")} description={t("settings.appIcon.description")}>
                      <div className="settings-choice-grid settings-choice-grid--two" role="radiogroup" aria-label={t("settings.appIcon.groupLabel")}>
                        <AppIconChoice
                          title={t("settings.appIcon.brand")}
                          description={t("settings.appIcon.default")}
                          source={appIconDefault}
                          chosen={appIcon === "default"}
                          pending={pendingAppIcon === "default"}
                          disabled={Boolean(bridgeError) || Boolean(pendingAppIcon) || Boolean(appIconAction)}
                          onSelect={() => void changeAppIcon("default")}
                        />
                        <AppIconChoice
                          title={t("settings.appIcon.companion")}
                          description={t("settings.appIcon.customizable")}
                          source={appIcon.startsWith("custom:")
                            ? customAppIcons.find((icon) => `custom:${icon.id}` === appIcon)?.dataUrl ?? appIconMascot
                            : appIconMascot}
                          chosen={appIcon !== "default"}
                          pending={pendingAppIcon !== null && pendingAppIcon !== "default"}
                          disabled={Boolean(bridgeError) || Boolean(pendingAppIcon) || Boolean(appIconAction)}
                          onSelect={() => void changeAppIcon(
                            appIcon.startsWith("custom:") ? appIcon : "mascot"
                          )}
                          onManage={() => {
                            setAppIconError(null);
                            setAppIconPickerOpen(true);
                          }}
                        />
                      </div>
                      {appIconError ? <p className="text-xs text-destructive">{appIconError}</p> : null}
                    </SettingRow>
                  </SettingsGroup> : null}

                  {systemPage === "storage" ? <>
                  <SettingsGroup title={t("settings.storage")} hideHeading>
                    <SettingRow title={t("settings.downloadDirectory.title")} description={t("settings.downloadDirectory.description")}>
                      <div className="flex gap-2">
                        <Input
                          className="min-w-0 flex-1"
                          value={directoryDraft}
                          disabled={Boolean(bridgeError) || savingDirectory}
                          placeholder={t("settings.downloadDirectory.placeholder")}
                          aria-label={t("settings.downloadDirectory.title")}
                          onChange={(event) => {
                            setDirectoryDraft(event.target.value);
                            setDirectoryError(null);
                          }}
                          onKeyDown={(event) => {
                            if (event.key === "Enter") void applyDirectory();
                          }}
                        />
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          disabled={Boolean(bridgeError) || savingDirectory}
                          aria-label={uiText("选择下载目录")}
                          title={uiText("选择下载目录")}
                          className="shrink-0"
                          onClick={() => void chooseDirectory()}
                        >
                          {savingDirectory ? <Loader2 className="h-4 w-4 animate-spin" /> : <FolderOpen className="h-4 w-4" />}
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          disabled={Boolean(bridgeError) || savingDirectory || !directoryDraft.trim()}
                          className="shrink-0 whitespace-nowrap px-3"
                          onClick={() => void applyDirectory()}
                        >
                          {uiText("应用")}</Button>
                      </div>
                      {directoryError ? <p role="alert" className="text-xs text-destructive">{directoryError}</p> : null}
                    </SettingRow>
                    <SettingRow
                      title={t("settings.clearCache.title")}
                      description={t("settings.clearCache.description")}
                      control={
                        <Button
                          type="button"
                          variant="outline"
                          disabled={Boolean(bridgeError) || clearingCache}
                          className="shrink-0"
                          onClick={(event) => { confirmationTrigger.current = event.currentTarget; setConfirmation("cache"); }}
                        >
                          {clearingCache ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                          {clearingCache ? t("settings.clearCache.pending") : t("settings.clearCache.action")}
                        </Button>
                      }
                    >
                      {cacheClearResult ? (
                        <p role={cacheClearResult.ok ? "status" : "alert"} className={cn("text-xs", cacheClearResult.ok ? "text-muted-foreground" : "text-destructive")}>
                          {cacheClearResult.message}
                        </p>
                      ) : null}
                    </SettingRow>
                  </SettingsGroup>

                  {ONLINE_SHARING_AVAILABLE ? <SettingsGroup title={uiText("在线分享")}>
                    <SharingBackendSettings />
                    <SettingRow
                      interactive
                      title={uiText("快速分享图片")}
                      description={uiText("优先设备直连，连接失败时使用加密中继。分享持续到手动关闭、到期或退出 App。")}
                      control={
                        <Switch
                          checked={onlineImageSharingEnabled}
                          onCheckedChange={onOnlineImageSharingEnabledChange}
                        />
                      }
                    />
                  </SettingsGroup> : null}
                  </> : null}

                  {systemPage === "notifications" ? <>
                  <SettingsGroup title={uiText("通知")}>
                    <SettingRow
                      stackControlOnNarrow
                      title={uiText("系统通知")}
                      description={uiText("图片生成或编辑完成后发送桌面提醒。")}
                      control={
                        <div className="flex flex-wrap items-center gap-2">
                          <Button
                            type="button"
                            variant="outline"
                            disabled={Boolean(bridgeError) || notificationTesting}
                            onClick={() => void testSystemNotification()}
                          >
                            {notificationTesting
                              ? <Loader2 className="h-4 w-4 animate-spin" />
                              : <BellRing className="h-4 w-4" />}
                            {notificationTesting ? uiText("正在发送测试通知…") : uiText("测试通知")}</Button>
                          <Button
                            type="button"
                            variant="outline"
                            disabled={Boolean(bridgeError)}
                            onClick={() => void openNotificationSettings()}
                          >
                            {uiText("系统设置")}</Button>
                        </div>
                      }
                    >
                      {notificationTestResult ? (
                        <p role={notificationTestResult.ok ? "status" : "alert"} className={cn(
                          "text-xs leading-5",
                          notificationTestResult.ok ? "text-muted-foreground" : "text-destructive"
                        )}>
                          {notificationTestResult.message}
                        </p>
                      ) : null}
                    </SettingRow>
                  </SettingsGroup>

                  <SettingsGroup title={uiText("更新")}>
                    <SettingRow
                      interactive
                      title={uiText("参与开发者计划（Beta）")}
                      description={uiText("抢先接收 Beta 测试版更新推送。Beta 版本可能不稳定，可随时退出，退出后会在下一个正式版发布时回到稳定通道。")}
                      control={
                        <Switch
                          checked={updateCenter.state?.channel === "beta"}
                          disabled={Boolean(bridgeError) || !updateCenter.state || changingUpdateChannel}
                          aria-busy={changingUpdateChannel}
                          onCheckedChange={(next) => {
                            setChangingUpdateChannel(true);
                            void updateCenter.setChannel(next ? "beta" : "stable").finally(() => setChangingUpdateChannel(false));
                          }}
                        />
                      }
                    />
                  </SettingsGroup>
                  </> : null}
                  </>
                  ) : section === "ai" ? (
                  <>
                  <SettingsGroup title={uiText("使用与交互")}>
                    <SettingRow
                      interactive
                      title={uiText("显示创作助手")}
                      description={uiText("在画板输入区显示 AI 助手入口，并启用对应快捷键。")}
                      control={<Switch checked={boardAssistantEnabled} onCheckedChange={onBoardAssistantEnabledChange} />}
                    />
                    <SettingRow
                      interactive
                      disabled={!boardAssistantEnabled}
                      title={uiText("自动理解输入")}
                      description={uiText("添加引用或输入文字后，自动识别上下文、解析意图并给出建议。")}
                      control={
                        <Switch
                          checked={boardAssistantAwarenessEnabled}
                          disabled={!boardAssistantEnabled}
                          onCheckedChange={onBoardAssistantAwarenessEnabledChange}
                        />
                      }
                    />
                    <SettingRow
                      interactive
                      disabled={!boardAssistantEnabled}
                      title={uiText("后续问题推荐")}
                      description={uiText("在助手对话底部显示可继续追问的推荐问题。")}
                      control={
                        <Switch
                          checked={boardAssistantIntentSuggestionsEnabled}
                          disabled={!boardAssistantEnabled}
                          onCheckedChange={onBoardAssistantIntentSuggestionsEnabledChange}
                        />
                      }
                    />
                    <SettingRow
                      disabled={!boardAssistantEnabled || !boardAssistantIntentSuggestionsEnabled}
                      title={uiText("推荐问题数量")}
                      description={uiText("控制每次显示的后续问题数量。")}
                    >
                      <ChoiceGrid
                        columns={3}
                        disabled={!boardAssistantEnabled || !boardAssistantIntentSuggestionsEnabled}
                        ariaLabel={uiText("推荐问题数量")}
                        value={String(boardAssistantIntentSuggestionCount) as "3" | "4" | "5"}
                        onChange={(value) => {
                          onBoardAssistantIntentSuggestionCountChange(
                            Number(value) as AssistantIntentSuggestionCount
                          );
                        }}
                        options={[
                          { value: "3", title: uiText("3 条"), description: uiText("默认") },
                          { value: "4", title: uiText("4 条") },
                          { value: "5", title: uiText("5 条"), description: uiText("最多") }
                        ]}
                      />
                    </SettingRow>
                  </SettingsGroup>

                  <SettingsGroup title={uiText("图片编辑")}>
                    <SettingRow
                      interactive
                      disabled={!editSmartSuggestionsAvailable}
                      title={uiText("AI 编辑建议")}
                      description={
                        editSmartSuggestionsAvailable
                          ? uiText("进入图片编辑时自动生成修改建议。")
                          : uiText("请在“模型与服务”中配置支持图片理解的文本模型。")
                      }
                      control={
                        <Switch
                          checked={editSmartSuggestionsEnabled}
                          disabled={!editSmartSuggestionsAvailable}
                          onCheckedChange={onEditSmartSuggestionsEnabledChange}
                        />
                      }
                    />
                  </SettingsGroup>

                  <SettingsGroup title={uiText("助手记忆")}>
                    <SettingRow
                      interactive
                      title={uiText("使用记忆")}
                      description={uiText("记录近期提示词、创作操作和评论，在调用助手时作为可选参考。内容保存在本机。")}
                      control={<Switch checked={memoryEnabled} onCheckedChange={onMemoryEnabledChange} />}
                    />
                    <SettingRow
                      disabled={!memoryEnabled}
                      title={uiText("使用程度")}
                      description={uiText("控制助手参考历史的范围和数量；当前指令始终优先。")}
                    >
                      <ChoiceGrid
                        columns={3}
                        disabled={!memoryEnabled}
                        ariaLabel={uiText("记忆使用程度")}
                        value={memoryUsageLevel}
                        onChange={onMemoryUsageLevelChange}
                        options={[
                          { value: "cautious", title: uiText("谨慎"), description: uiText("当前画板 · 近 7 天") },
                          { value: "balanced", title: uiText("平衡"), description: uiText("相关场景 · 近 90 天") },
                          { value: "active", title: uiText("积极"), description: uiText("更广范围 · 近 1 年") }
                        ]}
                      />
                    </SettingRow>
                    <SettingRow
                      title={uiText("本地记忆")}
                      description={
                        memoryStats
                          ? uiText("{{ui:0}} 条有效记忆 · {{ui:1}} 条来源记录{{ui:2}}", [memoryStats.activeMemoryCount, memoryStats.eventCount, memoryStats.lastOrganizedAt ? uiText(" · 最近整理 {{ui:0}}", [new Date(memoryStats.lastOrganizedAt).toLocaleDateString(locale)]) : ""])
                          : memoryError || bridgeError || uiText("正在读取记忆状态…")
                      }
                      control={
                        <div className="flex items-center gap-2">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={clearingMemory || Boolean(bridgeError)}
                            onClick={() => setMemoryManagerOpen(true)}
                          >
                            <Eye className="h-3.5 w-3.5" />
                            {uiText("查看")}</Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={clearingMemory || Boolean(bridgeError) || !memoryStats || memoryStats.eventCount === 0}
                            onClick={(event) => { confirmationTrigger.current = event.currentTarget; setConfirmation("memory"); }}
                          >
                            {clearingMemory ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                            {uiText("清除")}</Button>
                        </div>
                      }
                    >
                      {memoryStats && memoryError ? <p role="alert" className="text-xs text-destructive">{memoryError}</p> : null}
                    </SettingRow>
                  </SettingsGroup>
                  </>
                  ) : (
                  <>
                  {boardPage === "生成与输入" ? (
                  <SettingsGroup hideHeading title={uiText("生成与输入")}>
                    <SettingRow title={uiText("生成按钮样式")} description={uiText("选择画板底部主生成按钮的视觉效果。")}>
                      <div className="settings-generate-options" role="radiogroup" aria-label={uiText("生成按钮样式")}>
                        {(
                          [
                            { value: "folded", title: "折角粒子" },
                            { value: "glow", title: "光环星芒" },
                            { value: "prismatic", title: "幻彩流光" },
                            { value: "send", title: "飞行发送" }
                          ] as Array<{ value: GenerateButtonStyle; title: string }>
                        ).map((option) => (
                          <div
                            key={option.value}
                            className={cn(
                              "flex min-w-0 cursor-pointer flex-col items-center gap-2 rounded-md px-2 py-3 transition-colors duration-150",
                              generateButtonStyle === option.value
                                ? SETTINGS_OPTION_SELECTED_CLASS
                                : "text-muted-foreground hover:bg-background/55 hover:text-foreground"
                            )}
                            onClick={() => onGenerateButtonStyleChange(option.value)}
                          >
                            <GenerateActionButton
                              buttonStyle={option.value}
                              role="radio"
                              aria-checked={generateButtonStyle === option.value}
                              aria-label={uiText("选择{{ui:0}}样式", [uiText(option.title)])}
                              onClick={(event) => {
                                event.stopPropagation();
                                onGenerateButtonStyleChange(option.value);
                              }}
                            >
                              {uiText("生成")}</GenerateActionButton>
                            <span className={cn(
                              "text-xs font-medium",
                              generateButtonStyle === option.value ? "text-foreground" : "text-muted-foreground"
                            )}>{uiText(option.title)}</span>
                          </div>
                        ))}
                      </div>
                    </SettingRow>
                    <SettingRow
                      interactive
                      title={uiText("输入框锚点展开收起")}
                      description={uiText("开启后，底部输入框失去焦点时收窄，聚焦时平滑展开；关闭则始终保持宽模式。")}
                      control={<Switch checked={promptDockAutoCollapse} onCheckedChange={onPromptDockAutoCollapseChange} />}
                    />
                    <SettingRow
                      interactive
                      title={uiText("高级视频模式")}
                      description={uiText("开启后显示视频改编和继续生成入口；关闭时仅保留新建视频。")}
                      control={<Switch checked={advancedVideoModesEnabled} onCheckedChange={onAdvancedVideoModesEnabledChange} />}
                    />
                    <SettingRow
                      interactive
                      title={uiText("常用场景快捷建议")}
                      description={uiText("在输入框上方显示常用场景建议；关闭后隐藏整条建议栏。")}
                      control={<Switch checked={boardSmartSuggestionsEnabled} onCheckedChange={onBoardSmartSuggestionsEnabledChange} />}
                    />
                  </SettingsGroup>
                  ) : null}

                  {boardPage === "画板工具" ? (
                  <SettingsGroup hideHeading title={uiText("画板工具")}>
                    <SettingRow
                      interactive
                      title={uiText("画板评论")}
                      description={uiText("开启后显示顶部评论入口和画布评论标记，并启用 C 快捷键。")}
                      control={<Switch aria-label={uiText("画板评论")} checked={boardCommentsEnabled} onCheckedChange={onBoardCommentsEnabledChange} />}
                    />
                    <SettingRow
                      interactive
                      title={uiText("画廊")}
                      description={uiText("开启后显示顶部画廊入口，并启用 G 快捷键。")}
                      control={<Switch aria-label={uiText("画廊")} checked={boardGalleryEnabled} onCheckedChange={onBoardGalleryEnabledChange} />}
                    />
                  </SettingsGroup>
                  ) : null}

                  {boardPage === "图片操作" ? (
                  <SettingsGroup hideHeading title={uiText("图片操作")}>
                    <SettingRow
                      title={uiText("复制图片格式")}
                      description={uiText("设置“复制原图”和对应快捷键写入系统剪贴板的格式。")}
                    >
                      <ChoiceGrid
                        columns={2}
                        ariaLabel={uiText("复制图片格式")}
                        value={copyImageFormat}
                        onChange={onCopyImageFormatChange}
                        options={[
                          { value: "png", title: "PNG", description: uiText("高清静态图，保留完整色彩") },
                          { value: "gif", title: "GIF", description: uiText("保留动图；静态图转为单帧 GIF") }
                        ]}
                      />
                    </SettingRow>
                    <SettingRow
                      interactive
                      title={uiText("微信表情导出")}
                      description={uiText("实验性功能。开启后，图片菜单和多选工具栏会显示微信表情导出入口。")}
                      control={
                        <Switch
                          checked={wechatStickerExportEnabled}
                          onCheckedChange={onWechatStickerExportEnabledChange}
                        />
                      }
                    />
                    <SettingRow
                      interactive
                      title={uiText("悬停图片时显示工具栏")}
                      description={uiText("开启后，将鼠标移到图片上即可显示操作工具栏；关闭时需先点击选中图片。")}
                      control={
                        <Switch
                          checked={canvasImageToolbarOnHover}
                          onCheckedChange={onCanvasImageToolbarOnHoverChange}
                        />
                      }
                    />
                    <SettingRow title={uiText("双击画板图片")} description={uiText("设置在画板中双击图片时触发的快捷操作。")}>
                      <ChoiceGrid
                        columns={3}
                        ariaLabel={uiText("双击画板图片")}
                        value={imageDoubleClickAction}
                        onChange={onImageDoubleClickActionChange}
                        options={[
                          { value: "edit", title: uiText("进入编辑"), description: uiText("打开编辑模式") },
                          { value: "reference", title: uiText("添加到引用"), description: uiText("加入输入框参考图") },
                          { value: "focus", title: uiText("聚焦图片"), description: uiText("居中并放大（默认）") }
                        ]}
                      />
                    </SettingRow>
                    <SettingRow title={uiText("编辑态查看图片信息")} description={uiText("编辑模式下点击图片，用哪种方式展示它的提示词与引用图。")}>
                      <ChoiceGrid
                        columns={2}
                        ariaLabel={uiText("编辑态查看图片信息")}
                        value={editInfoMode}
                        onChange={onEditInfoModeChange}
                        options={[
                          { value: "flip", title: uiText("图片翻转"), description: uiText("点击图片翻到背面看提示词") },
                          { value: "panel", title: uiText("右侧面板"), description: uiText("右侧滑出，打字机展示提示词") }
                        ]}
                      />
                    </SettingRow>
                  </SettingsGroup>
                  ) : null}

                  {boardPage === "画布显示与性能" ? (
                  <SettingsGroup hideHeading title={uiText("画布显示与性能")}>
                    <SettingRow
                      interactive
                      title={t("settings.canvasRelationshipHoverHighlight.title")}
                      description={t("settings.canvasRelationshipHoverHighlight.description")}
                      control={<Switch checked={canvasRelationshipHoverHighlight} onCheckedChange={onCanvasRelationshipHoverHighlightChange} />}
                    />
                    <SettingRow
                      interactive
                      title={uiText("显示画布小地图")}
                      description={uiText("在画布左下角固定显示全局缩略图，位于缩放工具栏上方。")}
                      control={<Switch checked={canvasMinimapVisible} onCheckedChange={onCanvasMinimapVisibleChange} />}
                    />
                    <SettingRow
                      interactive
                      title={uiText("缩小画板时使用缩略图")}
                      description={uiText("性能优化。开启后，低倍率画板使用较小预览图以降低显存占用；关闭时始终显示原图。")}
                      control={<Switch checked={canvasThumbnailPreview} onCheckedChange={onCanvasThumbnailPreviewChange} />}
                    />
                  </SettingsGroup>
                  ) : null}

                  {boardPage === "版本管理" ? (
                  <SettingsGroup hideHeading title={uiText("版本管理")}>
                    <SettingRow title={uiText("版本分离方式")} description={uiText("设置从版本栈分离单个版本或全部版本时，是否保留原版本栈。")}>
                      <ChoiceGrid
                        columns={2}
                        ariaLabel={uiText("版本分离方式")}
                        value={versionSeparationMode}
                        onChange={onVersionSeparationModeChange}
                        options={[
                          { value: "copy", title: uiText("复制分离"), description: uiText("保留原版本栈（默认）") },
                          { value: "extract", title: uiText("直接分离"), description: uiText("从原版本栈移出") }
                        ]}
                      />
                    </SettingRow>
                  </SettingsGroup>
                  ) : null}
                  </>
                  )}
                  </div>
                </PageContainer>
              </>
            )}
            </div>
          </section>
        </div>
      </DialogContent>
      <Dialog open={Boolean(confirmation)} onOpenChange={(next) => { if (!next) setConfirmation(null); }}>
        <DialogContent
          hideClose
          role="alertdialog"
          onPointerDownOutside={(event) => event.preventDefault()}
          className="settings-aux-dialog w-[calc(100%-2rem)] max-w-[400px]"
          onCloseAutoFocus={(event) => {
            const trigger = confirmationTrigger.current;
            if (!trigger?.isConnected) return;
            event.preventDefault();
            if (!trigger.disabled) trigger.focus();
            else document.getElementById(settingsPanelId)?.focus();
          }}
        >
          <DialogHeader>
            <DialogTitle>{confirmation === "cache" ? t("settings.clearCache.title") : uiText("清除助手记忆")}</DialogTitle>
            <DialogDescription>{confirmation === "cache" ? t("settings.clearCache.confirm") : uiText("清除全部助手记忆？画板、图片、生成历史、评论和助手对话原文不会被删除。")}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setConfirmation(null)}>{uiText("取消")}</Button>
            <Button type="button" variant="destructive" onClick={() => {
              const action = confirmation;
              setConfirmation(null);
              if (action === "cache") void clearAppCache();
              if (action === "memory") void clearAssistantMemory();
            }}>{uiText("清除")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog
        open={Boolean(assistantSkillEditor)}
        onOpenChange={(next) => {
          if (!next && !assistantSkillBusy) {
            setAssistantSkillEditor(null);
            setAssistantSkillError(null);
          }
        }}
      >
        <DialogContent className="settings-aux-dialog flex h-[min(760px,90vh)] max-w-3xl flex-col overflow-hidden p-0">
          <DialogHeader className="border-b px-5 py-4 pr-12">
            <DialogTitle>{assistantSkillEditor?.id ?? uiText("助手 Skill")}</DialogTitle>
            <DialogDescription>
              {uiText("保存后创建用户覆盖副本，只影响新会话。name 必须保持不变。")}</DialogDescription>
          </DialogHeader>
          <div className="min-h-0 flex-1 p-5">
            <Textarea
              value={assistantSkillDraft}
              disabled={assistantSkillBusy}
              spellCheck={false}
              onChange={(event) => setAssistantSkillDraft(event.target.value)}
              className="h-full min-h-0 resize-none font-mono text-xs leading-5"
              aria-label={uiText("编辑助手 Skill")}
            />
          </div>
          {assistantSkillError ? <p className="px-5 text-xs text-destructive">{assistantSkillError}</p> : null}
          <div className="flex flex-wrap justify-between gap-2 border-t px-5 py-4">
            <Button
              type="button"
              variant="outline"
              disabled={assistantSkillBusy || !assistantSkillEditor?.hasOverride}
              onClick={() => void resetAssistantSkill()}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              {uiText("重置为内置版本")}</Button>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={assistantSkillBusy}
                onClick={() => setAssistantSkillEditor(null)}
              >
                {uiText("取消")}</Button>
              <Button
                type="button"
                disabled={assistantSkillBusy || !assistantSkillDraft.trim()}
                onClick={() => void saveAssistantSkill()}
              >
                {assistantSkillBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                {uiText("保存覆盖")}</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
      {memoryManagerOpen ? (
        <MemoryManagerDialog
          open
          onOpenChange={setMemoryManagerOpen}
          onStatsChange={setMemoryStats}
        />
      ) : null}
      {appIconPickerOpen ? (
        <AppIconPickerDialog
          open
          appIcon={appIcon}
          customAppIcons={customAppIcons}
          busy={Boolean(pendingAppIcon) || Boolean(appIconAction)}
          error={appIconError}
          onOpenChange={setAppIconPickerOpen}
          onSelect={changeAppIcon}
          onUpload={uploadAppIcon}
          onDelete={deleteAppIcon}
        />
      ) : null}
    </Dialog>
  );
}
