---
name: iterlay-cli
description: 使用 Iterlay CLI 生成或修改图片、视频，继续画板创作，管理模板与素材，并按指定格式和尺寸交付。用户提出图片、视频或 Iterlay 创作需求时自动使用，支持 App 联动和独立工作区。
---

# 使用 Iterlay

通过 shell 调用 `iterlay`。用户给出创作需求就执行，不再询问是否开始；默认生成一张，只有要求多张或变体才增加数量。只调用 Skill 而没有任务时，简短询问要做什么。维护 Skill、检查配置不代表授权测试生成。

## 先走最短路径

新增的 `agent` 命令和 `--session` 需要 `status.data.agentWorkflowVersion === 1`。旧后台继续使用 `boards show`、原任务与历史定位，说明不能直接读取选中图片，不猜测“这张”；更新源码不代表安装版 App 已升级。

1. **沿用上下文。** 继续上一张、已有画板或任务时，复用已确认的主机、CLI、工作区、画板、模型及源版本。返回的 `sessionId` 是持久创作记录，后续提交用 `--session <id>`，新聊天先 `agent show <id> --json`；没有编号时用 `agent sessions --board <id> --json` 定位，不把全局最新任务当作这个聊天的上一张。不要每次微调都重新探测或建画板；上下文或配置变化时再核对。
2. **首次连接只查必要信息。** 在选定工作区运行 `iterlay status --json`、`iterlay providers list --kind image --json`（视频改用 `video`），检查退出码和 `ok`。优先使用用户指定或默认服务/模型；需要换模型、参考图、透明背景或特殊格式时，再查该服务的 `models list --provider <id> --json`。配置和凭据存在不等于上游可用，不为探测就绪额外付费生成。
3. **确认作品去向。** 指定画板用 `--board <id>`；“这张/选中的图片”先查 `iterlay agent context --json`，使用返回的 `nodeId`、`sourcePath`、`sourceVersionId`，不猜测目标。App 交接文件或创作记录已固定源时，按固定源执行，不用后来改变的选择替换它。“当前画板”可查 `boards active`；没有画板要求时沿用 CLI 默认画板，未配置时使用 `CLI 创作`。目标缺失或有多个候选才澄清。
4. **提交一次，等到结果。** 给图片提交保留稳定的 `--request-id`，用 `--out` 导出到用户指定位置或项目现有素材目录，避免覆盖已有文件。耗时任务用 `--async`，随后 `tasks wait <id>`；接受任务不算完成。
5. **检查并展示。** 检查文件真实格式、尺寸和可用的图片预览；先给预览/文件链接，App 模式附返回的 `links.nodes` 或 `links.board` 作为“在 Iterlay 查看”，由用户点击后导航。保留任务 ID、sessionId 和工作区用于续接。以 `outcome` 区分生成、交付和导出；`needs-delivery`/`needs-export` 报告“已生成，交付/导出待处理”，不把它当作需要重新生成。

已知命令直接用；只有语法不明才读 `iterlay help`，需要原始操作才查 `iterlay tools list --json` 的对应 schema。工具目录来自 CLI 本地包，不能证明后端支持。所有命令都保留选定的上下文参数，下面示例仅为简洁省略这些参数；提示词和 JSON 使用安全参数数组或正确的 shell 引用。

## 按用户说法选操作

| 用户要做什么 | 执行路径 |
| --- | --- |
| “帮我生成一张……” | `image generate --prompt "…" --request-id <id> --out ./result.png --json` |
| “把这个本地文件改成……” | `image edit --input ./source.png --prompt "…" --request-id <id> --out ./edited.png --json` |
| “继续改上一张 / 画板里的这张” | 从原任务或 `boards show <id>` 取固定源版本的 managed path，用 `call edit_image` 保留原节点版本链，随后等待任务；见[常用工作流](references/workflows.md#继续修改画板里的图片) |
| “要 JPG/WebP / 精确到某个尺寸” | 优先本地交付 `--delivery-format`、`--delivery-size`；已有结果用 `image deliver --job <job.id>`，不重复生成；见[本地交付](references/workflows.md#格式与精确尺寸) |
| “做成视频” | `video generate --prompt "…" --async --json`，再 `tasks wait <id> --kind video --out ./result.mp4 --json` |
| “把九宫格拆开” | 先看源图排列，再用本地 `image slice`，不调用模型；见 [CLI 切图](references/cli.md#local-slicing) |
| “按这个模板继续 / 处理 App 标注” | 读 [CLI 模板与标注流程](references/cli.md#reusable-image-templates)，保留模板规则或标注绑定的固定源版本 |
| “超时了 / 导出失败 / 接着上次” | 先查原任务，只继续等待、交付或导出；见[恢复表](references/workflows.md#中断与失败恢复) |

新图需要参考时用重复的 `--reference <file>`；后端原始操作使用返回的 managed path，不把任意本地路径当作托管素材。音频目前只支持 TTS 配置，不支持生成语音、音乐或音效。

## 项目素材

用户说“沿用项目风格”“做一套图标”或“继续上次的素材”时，先用 `project detect --json` 查看配色、字体和目录。有项目配置时用 `project recommend --query <需求关键词> --json` 找可复用的模板和素材。结合源码核对用途，已有项目配置优先。只需复用时避免再次生成。

- 批量交付、模板维护、素材整理和跨项目复用按[项目指南](references/project.md)执行。用户无需手写 JSON 或提供内部编号。
- 有多个候选时运行 `preview --run <批次> --json`，把 html 文件链接交给用户。收到选择清单后用 `approve --run <批次> --input <清单> --json` 应用。用户直接说明序号时按单项选择。检查 ready 后导出。

## 工作区不要串

| 目标 | 上下文 |
| --- | --- |
| 本机 App 画板、已存模型 | 默认 CLI；指定安装时用 `--app-path <App 根目录>` |
| 无 App / 服务器独立运行 | `--standalone`，有指定目录再加 `--user-data-path <目录>` |
| 继续历史任务 | 使用创建时的同一主机、CLI、模式和路径 |

npm 安装的 CLI 也能连接 App；默认优先发现 App，否则用 Node。独立工作区后续继续时保持 `--standalone`，避免后来安装 App 改变默认。两种工作区不自动同步，远程 Node 也不会出现在本机 App；不要把独立模式指向 App 数据目录模拟共享。

首次安装、非默认路径、服务器和连接错误才读 [runtime.md](references/runtime.md)。连接失败或后端不支持操作时核对原上下文与版本，不静默切工作区、复制凭据或重新生成。配置使用环境变量名/stdin，不读取设置文件或解密凭据。

## 生成与交付的底线

- 原图和本地转码/缩放结果属于同一次创作；保留原图，`--out` 的文件后缀不会改变编码。只改格式/尺寸时优先本地处理；裁切、留白的选择见[本地交付](references/workflows.md#格式与精确尺寸)。
- `image deliver` 默认只交付文件，不改画板当前版本；用户要求将交付规格应用到画板时才加 `--apply-to-board`。后台缺少 `exportOnlyDeliveryVersion` 时先说明需要升级，不绕过检查或静默改变画板。
- SVG/GIF 必须已有当前连接和模型的实测验证通过记录；能力声明不能替代验证。没有记录先按[特殊格式](references/workflows.md#svg--gif-实测验证)处理，未经单独授权不提交可能付费的验证请求，不把位图嵌入 SVG 冒充矢量。
- 超时、Ctrl+C 只停止等待；`unknown` 表示结果和费用未确定。保留 request/task ID，先查原任务与历史，不盲目重发。导出失败用原任务重导出；本地交付失败用 `image deliver`，不要再次调用模型。
- 批次、精确尺寸、图片编辑或裁切敏感作品读 [visual-qa.md](references/visual-qa.md)。无法查看图片就如实标注内容未验收，不凭提示词或画板无重叠断言图片没裁切。视频交付托管/导出文件，不交付临时上游 URL。
- 与用户同时操作 App 时保持当前画板、选择、草稿和视口。除非要求打开或展示画板，不自动调用 `boards open`、`focus_nodes`、`fit_board_view`。独立模式不调用窗口操作或桌面 ZIP 导出；任务结束不停止共享后端。

模型配置、素材、模板、切图、标注的具体参数按需查 [cli.md](references/cli.md)。`guard descriptor` 只读可选的命令审查元数据，不安装 Guard，也不授予权限。
