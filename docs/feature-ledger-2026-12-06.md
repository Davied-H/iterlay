# Iterlay 页面与功能台账

更新时间：2026-12-08

盘点范围：iterlay-app 当前源码、中文功能文档、CLI 工具目录和已有验证记录。

用途：作为产品、设计、开发、测试和发布的共同清单。

## 状态说明

| 状态 | 含义 |
| --- | --- |
| 已实现 | 当前源码已有对应入口或服务逻辑。 |
| 已验证 | 有定向测试、构建、CLI 实测或隔离联调证据。 |
| 依赖配置 | 入口存在，但取决于 Provider、模型、授权或本地环境。 |
| 实验功能 | 已接入源码或插件，但不是所有安装包和场景都保证可用。 |
| 待验收 | 源码存在，需要在目标安装版或真实窗口继续检查。 |
| 已知限制 | 当前边界已经确认，后续可单独排期。 |

## 一、顶层页面与入口

| 页面 / 入口 | 用户任务 | 主要能力 | 状态 | 主要代码 |
| --- | --- | --- | --- | --- |
| 创作首页 | 开始一次生成或对话创作 | 提示词、普通/AI 模式、参考图、模板、Provider、参数、生成 | 已实现；依赖配置 | components/workbench/LibraryShell.tsx、CreationAssistantPage.tsx、PromptDock.tsx |
| 画板库 | 查找和管理画板 | 搜索、排序、卡片/列表、打开、重命名、复制、删除、导入、导出 | 已验证 | BoardLibrary.tsx、LibraryShell.tsx |
| 素材库 | 查找和复用素材 | 搜索、筛选、添加、定位来源、编辑、评论、删除 | 已实现 | AssetLibrary.tsx、AssetDetail.tsx |
| 模板库 | 复用视觉方向 | 创建、编辑、收藏、导入、导出、从图片提炼、应用模板 | 已实现；提炼依赖文本模型 | SceneLibrary.tsx、SceneCreator.tsx、TemplateExtractionDialog.tsx |
| 灵感 | 浏览创作参考 | 灵感来源和参考内容进入当前创作 | 已实现 | InspirationSources.tsx |
| 回收站 | 恢复或清理内容 | 画板回收站、图片回收站、恢复、保留期限 | 已实现 | BoardTrash.tsx、ImageTrashDialog.tsx |
| 画板工作区 | 组织创作 | 无限画布、图片/文字/视频/生成节点、连线、分组、缩放、小地图、自动保存 | 已验证 | CanvasBoard.tsx、CanvasSurface.tsx、CanvasController.ts |
| 设置 | 配置产品和模型 | 12 个设置页，见设置台账 | 已实现；安装版待验收 | ProviderSettingsDialog.tsx、settings/SettingsNavigation.tsx |
| 插件工具 | 使用扩展能力 | 插件列表、搜索、安装确认、权限、工作区工具 | 实验功能 | PluginTools.tsx、PluginFrame.tsx |
| 在线分享管理 | 管理分享 | 分享链接、二维码、状态、关闭分享、后台配置 | 已实现；依赖后台 | OnlineShareManagerDialog.tsx |
| 创作助手会话 | 用对话拆解任务 | 流式回复、计划、确认卡、产物、打开画板 | 已实现；依赖文本 Provider | CreationAssistantPage.tsx、AssistantChat.tsx |
| 全局命令面板 | 快速查找画板和操作 | ⌘K / Ctrl+K、画板搜索、页面跳转、新建/导入/导出、设置与快捷键帮助；入口位于库侧栏和画板顶栏 | 定向测试与构建通过；2026-12-08 已安装本机并验证签名、启动及原数据；用户自行验收视觉 | CommandPalette.tsx、WorkbenchCommandPalette.tsx、CommandPaletteTrigger.tsx、lib/command-palette.ts |

## 二、画板工作区功能

| 功能 | 说明 | 状态 | 代码 / 验证 |
| --- | --- | --- | --- |
| 无限画布 | 平移、缩放、适配视图、小地图 | 已实现 | CanvasBoard.tsx、画布 viewport hooks |
| 选择与批量选择 | 选择节点、框选、键盘操作、聚焦节点 | 已实现 | use-canvas-selection-actions.ts |
| 移动与缩放节点 | 拖动、调整宽度、自动布局 | 已实现；拖动坐标纳入外部同步 | use-canvas-node-layout-interactions.ts |
| 图片节点 | 查看、选择、编辑、参考、复制、更多操作 | 已实现 | ImageNode.tsx |
| 文本节点 | 记录提示词和创作意图，自动/手动高度 | 已实现；外部保存前 flush 草稿 | TextNode.tsx、use-debounced-node-commit.ts |
| 视频节点 | 播放、版本、下载、抽帧、改编、延长、音频引用 | 已实现；依赖视频模型 | VideoNode.tsx |
| 图片生成节点 | 提示词、模型和参数作为工作流节点 | 已实现 | GenerationNode.tsx |
| 视频生成节点 | 文生视频、图生视频、首尾帧、参考视频和音频 | 已实现；依赖模型 | VideoGenerationNode.tsx |
| 连接线 | 视觉关系、参考关系、端点、路由、标签、箭头 | 已实现 | ConnectionController.tsx、connection-routing.ts |
| 分组与布局 | 分组、横向/纵向/网格排列 | 已实现 | canvas-node-layout.ts、CLI arrange_images |
| 撤销 / 重做 | 画布位置、节点、连线和版本操作 | 已实现；外部 Agent 结果受保护 | App.tsx、canvas-history.ts |
| 自动保存 | 防抖保存、关闭前 flush、失败重试、revision 合并 | 已验证 | use-board-persistence.ts、board-save-coordinator.ts |
| Agent 增量同步 | CLI 更新不重开画板，保留草稿、选择和视口 | 已验证 | external-board-sync.ts、reconcile-board-save.ts |
| 快捷键 | 生成、编辑、切换工具、适配画布、画板切换、帮助 | 已实现 | CanvasShortcutHelpDialog.tsx、canvas-shortcuts.ts |
| 空白画板起步 | 导入图片、素材库、提示词起步、最近素材 | 已实现 | EmptyCanvasStart.tsx、CanvasOverlays.tsx |
| 代码 Canvas | HTML/React/Vue 代码节点、预览、控制台、沙箱 | 实验功能 | components/code-canvas |
| 漫剧工作区 | 设定、角色、片段脚本、子画板和视频入口 | 实验功能；依赖插件 | ComicDramaWorkspace.tsx |
| 视频序列 | 片段排序、序列编辑、MP4/H.264 导出 | 实验功能 | components/video-sequence |

## 三、图片生成、编辑与版本

| 功能 | 说明 | 状态 | 关键位置 |
| --- | --- | --- | --- |
| 文生图 | 输入提示词生成一张或多张图片 | 已实现；依赖 Provider | create-generation-controller.ts、image-generation.ts |
| 参考图生成 | 使用受管图片作为参考 | 已实现；能力由模型决定 | ReferencePicker.tsx |
| 自然语言编辑 | 对已有图片继续修改 | 已实现；依赖编辑接口 | EditLightbox.tsx、create-generation-controller.ts |
| 编辑助手 | 先澄清目标再生成 | 已实现 | PromptFusionDock.tsx、AssistantChat.tsx |
| 标注 / 蒙版需求 | 保存固定源版本，供 Agent 接续 | 已实现 | ModificationRequestsDialog.tsx、modification-requests.ts |
| 图片版本 | 切换、滑块对比、分离/复制版本 | 已实现；原图与交付图同属一个创作版本 | image-versions.ts、ImageNodeVersions.tsx |
| 模型原图 | 保存 Provider 原始文件 | 已实现；归档和回收站保护 | BoardStore、board-archive.ts |
| 本地交付 | PNG/JPEG/WebP、缩放、裁切、留白、质量设置 | 已实现；失败可重试 | image-output-delivery.ts、ImageDeliveryDialog.tsx |
| SVG | 原生或作者模型模式 | 实验/依赖配置；需真实验证 | provider-output-verification.ts |
| GIF | 多帧 GIF 输出 | 实验/依赖模型；需真实验证 | GIF 输出与验证逻辑 |
| 生成历史 | 任务、提示词、Provider、状态、缩略图、复用提示词 | 已实现 | HistoryRail.tsx、use-board-history.ts |
| 任务状态 | 排队、生成中、编辑中、成功、失败、交付待处理 | 已验证；并发状态已修复 | BoardGenerationStatus.tsx |
| 稳定请求 ID | 请求丢响应后安全查询，避免重复生成 | 已实现 | WorkspaceCommands、requestId/clientTaskId |

## 四、视频、素材、模板与交付

| 分类 | 功能 | 状态 |
| --- | --- | --- |
| 视频 | 文生视频、图生视频、首尾帧、改编、延长 | 已实现；依赖模型 |
| 视频 | 任务轮询、重启恢复、停止本地轮询、导入、抽帧 | 已实现 |
| 视频 | 版本、序列编辑、MP4/H.264 导出 | 已实现/实验功能 |
| 素材 | 图片和视频导入、跨画板整理、定位来源 | 已实现 |
| 素材 | 图片切片、单张下载、ZIP 导出、微信表情导出 | 已实现 |
| 模板 | 创建、整理、导入、导出、图片提炼、提示词组织 | 已实现；提炼依赖文本模型 |
| 画板包 | .itb 导入/导出、路径和版本重映射 | 已实现；有归档测试 |
| 交付 | 固定源版本、用途、文件路径、格式、尺寸和适配方式 | 已实现；源版本失效时拒绝静默替换 |
| 在线分享 | 图片、文件、微信表情链接/二维码、关闭分享 | 已实现；依赖后台和认证 |

## 五、创作助手与记忆

| 功能 | 说明 | 状态 |
| --- | --- | --- |
| 创作助手对话 | 流式对话、上下文、建议、分支和任务状态 | 已实现；依赖文本 Provider |
| 提示词融合 | AI 建议、草稿、参考图和编辑目标融合 | 已实现 |
| 输入区状态胶囊 | 失焦延迟收起、保留草稿和任务状态、点击恢复 | 已验证 |
| 助手记忆 | 读取、生成、整理、删除本地记忆 | 已实现 |
| 助手权限 | 控制模型调用、工具和记忆能力 | 已实现 |
| Pi Agent 记录 | 查看 Agent 运行记录和工具调用 | 已实现；依赖配置 |
| 创作会话 | 保存、恢复会话，打开关联画板 | 已实现 |
| 产物面板 | 管理助手生成的图片、视频、模板等 | 已实现 |

## 六、设置台账

### 画板设置

| 设置页 | 管理内容 | 状态 |
| --- | --- | --- |
| 生成与输入 | 默认生成行为、输入区、快捷输入、生成入口 | 已实现 |
| 画板工具 | 工具栏、节点工具、评论和画板交互 | 已实现 |
| 图片操作 | 双击动作、图片工具、下载、分享、参考图 | 已实现 |
| 画布显示与性能 | 画布显示、缩略图、预加载和性能 | 已实现 |
| 版本管理 | 版本分离、版本显示、最终稿和交付规则 | 已实现；版本语义已修复 |

### AI 设置

| 设置页 | 管理内容 | 状态 |
| --- | --- | --- |
| 模型与服务 | 图片、视频、文本、音频 Provider、模型和授权 | 已实现；能力需按连接实测 |
| 创作助手 | 助手交互、编辑建议、本地记忆 | 已实现；依赖文本模型 |
| 助手能力 | Agent 权限、工具和 Web 搜索；任务不限固定轮数 | 已实现；依赖配置 |
| Coding Agent | CLI 默认画板、Skill 安装、Agent 客户端连接 | 已实现；工作区需保持一致 |

### 系统设置

| 设置页 | 管理内容 | 状态 |
| --- | --- | --- |
| 外观 | 语言、主题、应用图标 | 已实现 |
| 存储 | 下载目录、缓存、在线分享后台、清理数据 | 已实现 |
| 通知与更新 | 通知、更新渠道、更新中心 | 已实现；安装版需验收 |

## 七、Coding Agent / CLI 台账

| 分类 | 能力 |
| --- | --- |
| 状态发现 | status、Provider 列表、模型列表、工具 schema |
| Provider | 配置图片/视频/文本/音频服务、默认服务、模型和授权 |
| 画板 | 列表、读取、创建、打开、聚焦、适配视图、布局、移动、缩放、复制、回收 |
| 图片 | 生成、编辑、导入、读取、切片、切换版本、交付重试 |
| 视频 | 生成、状态、停止本地轮询、导入、抽帧、版本、改编和延长 |
| 素材 | 列表、导入、导出、读取受管素材 |
| 模板 | 列表、读取、创建、更新和复用 |
| 修改需求 | 列表、读取、澄清、认领、完成、固定源版本 |
| 历史任务 | 查询、稳定请求 ID、失败恢复 |
| 协同 | CLI 事件、增量同步、任务占位、视口/选择/草稿保护 |
| 运行模式 | App 连接、独立 Node、serve 服务器、独立工作区 |

## 八、插件与实验扩展

| 功能 | 说明 | 状态 |
| --- | --- | --- |
| 插件管理 | 安装、启用、停用、卸载、本地插件导入 | 实验功能 |
| 插件权限 | 读取/修改画板、存储、工作区返回等权限 | 实验功能；有权限确认 |
| 短剧助手 | 故事、角色、分镜、片段、制作工作区 | 实验功能；依赖官方插件 |
| 图片重建 | 图层、素材和 PSD 导出 | 实验功能；效果依赖图片和模型 |
| MasterGo 还原 | 读取规则、规划、提交/渲染和运行记录 | 实验功能；依赖配置 |
| 反馈 | 侧边反馈入口、提交和状态回传 | 已实现；依赖后台 |
| 推荐邀请 | 邀请码、推荐关系、礼物激活 | 依赖后台 |
| 更新中心 | 更新检查、渠道、安装和重启提示 | 已实现；安装版需验收 |

## 九、当前边界与待办

| 项目 | 当前结论 | 后续动作 |
| --- | --- | --- |
| Provider 能力 | 声明不等于真实支持，SVG/GIF/格式/尺寸需实测 | 连接变化后重新验证 |
| App 安装版 | 已完成当前源码 0.1.71 的本机 ad-hoc 安装，CLI 状态正常、35 个画板可读 | 公开发布仍需单独签名/公证流程 |
| 网页开发模式 | 使用本地隐藏 Electron 服务和隔离数据 | 不把网页模式当普通安装版 |
| 多端协同 | 已验证同一 App 工作区内 Codex/CLI 与画板协同 | 跨主机和 standalone 不自动同步 |
| 真实模型验证 | 本轮联调用本地固定 Provider，未调用真实模型；不为 readiness 额外付费 | 具体 SVG/GIF/JPEG/尺寸能力需明确授权一次付费测试 |
| 插件市场 | 有本地插件管理器，公开市场和自动更新未完成 | 单独排期 |
| 视觉验收 | 源码、构建和隔离联调通过，安装版仍需查看 | 更新安装版后逐页面验收 |

## 十、来源与维护规则

主要来源：README.md、README.zh-CN.md、docs/features.zh-CN.md、docs/usage.zh-CN.md、src/App.tsx、src/components、src/features、shared、electron/workspace-tools.ts、cli/README.md。

维护规则：

1. 新增页面补到顶层页面表。
2. 新增能力补到对应功能分类，并填写依赖、状态和代码位置。
3. 行为改变同时更新当前边界和待办。
4. 测试、构建、真实窗口和真实 Provider 验证分别记录。
5. 当前源码、安装版和公开发布状态分开记录。
