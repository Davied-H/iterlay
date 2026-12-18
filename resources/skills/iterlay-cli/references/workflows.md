# 常用工作流与恢复

以下命令省略运行上下文参数；执行时始终沿用选定的主机、CLI、模式和工作区。所有占位 ID、路径换成真实返回值。普通生成不需要通读本文件。

## 当前画板与连续创作

新后台在 `status` 返回 `agentWorkflowVersion:1`。`iterlay agent context --json` 读取 App 实时选择及固定源版本；没有选择时 `images` 为空，不代表可以任选图片。已从 App 交接的上下文优先使用其中的 `sessionId` 和固定源。

```sh
iterlay agent sessions --board <board-id> --json
iterlay agent show <session-id> --json
iterlay image generate --session <session-id> --prompt "下一张内容" --request-id <新请求ID> --out ./next.png --json
```

创作记录持久保留固定源、任务、实际使用模型、托管结果和 CLI 成功导出的路径；重启或新聊天都可查询。`--session` 沿用记录的画板与同类最近任务的模型，不能同时指定另一画板；用户明确换模型可传 `--provider`/`--model`。不同创作不要混用记录。编辑仍使用固定 `sourcePath` 和 `nodeId`；记录中的最后结果不等于当前 App 选择。

用户说“当前画板”时：

```sh
iterlay boards active --json
iterlay boards show <返回的画板ID> --json
```

`boards active` 对应 `get_active_board`，返回工作区记录的当前/最近打开画板或 `null`，不返回用户当前选中的图片。锁定该画板 ID，后续显式传 `--board`，不在每次生成前重新跟随用户切板。旧 CLI 未暴露此快捷命令时，检查工具目录是否有 `get_active_board`，再调用原始操作；后端也不支持时，用画板列表定位，不凭空推断当前画板。

用户未要求当前画板时，默认走 CLI 配置画板；未配置才复用/创建 `CLI 创作`。配置画板已删除会报错，改为明确有效的目标，不静默换画板。不要为了查询默认目标主动调用可能创建画板的 `resolve_generation_board`。

同一轮创作记住返回的 board ID、node ID、task ID、job ID 和 managed path。它们用途不同，不能互换。用户说“上一张”时优先定位本轮已交付的那张及版本；有多个候选才询问具体哪张，不重新导入导出图来代替原节点。

## 继续修改画板里的图片

```sh
iterlay boards show <board-id> --json
iterlay call edit_image --input '{"boardId":"<board-id>","nodeId":"<源节点ID>","sourcePath":"<固定源版本的managed-path>","sessionId":"<session-id>","prompt":"只把背景改成暖灰色，保持人物和构图","requestId":"<稳定请求ID>"}' --json
iterlay tasks wait <返回的generationId> --out ./edited.png --json
```

源图来自原任务或画板节点/版本；“当前版本”与“上次交付版本”不一定相同，按用户指定选取。`image edit --input` 会导入本地文件，适合新的外部素材；继续原节点用上述原始操作以保留版本链。

保持用户没有要求改变的主体、风格、尺寸和构图。原始 `edit_image` 也可传 `delivery` 和 `referencePaths`，字段以工具 schema 为准。App 保存的标注/蒙版请求有固定源与 claim 流程，另读 [cli.md](cli.md#saved-annotation-and-mask-requests)，不要拿节点当前版本替换它。

## 格式与精确尺寸

区分模型输出与最终文件：`--size` / `--output-format` 请求上游生成规格；`--delivery-size` / `--delivery-format` 对保留的原图做本地处理。只有要求模型原生输出格式时才优先请求对应 `--output-format`。普通 JPG/WebP 文件和精确尺寸优先用本地交付，避免依赖上游兑现像素或编码。

先确认 `status.data.imageDeliveryVersion === 1`。没有该能力时说明当前后端需要更新，不切到另一工作区来规避兼容性问题。不能把更新源码或 CLI 当作已更新安装版 App。

新生成并交付一张 1200×2000 JPG，完整保留内容、必要时留白：

```sh
iterlay image generate --prompt "极简咖啡海报，3:5 构图，完整保留标题与杯子" \
  --request-id <稳定请求ID> --delivery-format jpeg --delivery-size 1200x2000 \
  --fit contain --out ./coffee.jpg --json
```

已有原图只需重新交付，或本地交付失败时：

```sh
iterlay tasks get <task-id> --json
iterlay image deliver --job <task.job.id> --delivery-format jpeg \
  --delivery-size 1200x2000 --fit contain --out ./coffee.jpg --json
```

`--job` 使用 `tasks get` 返回的 `data.job.id`，不是 `generationId` 或 request ID。`image deliver` 复用原图，不调用模型，默认更新任务交付文件但不改变画板节点。只有用户要求替换画板当前版本时才加 `--apply-to-board`；结果的 `appliedToBoard` 表示是否选择应用。独立交付要求 `status.data.exportOnlyDeliveryVersion === 1`，旧后台不会被当作支持无副作用导出。

| 适配方式 | 效果与选择 |
| --- | --- |
| `scale` | 默认方式；目标比例偏差超过 5% 时失败并保留原图，小幅比例差可能拉伸。相同比例优先用它 |
| `contain` | 完整内容，等比缩放，必要时留白；未指定裁切且内容完整优先时采用，并说明有留白 |
| `cover` | 中央裁切并填满；仅在用户允许裁切时采用 |

若用户同时要求“无留白、无裁切、无变形”且原图比例不同，说明冲突并让用户选择，不擅自裁切。JPEG 不保留透明度；需要透明输出时选支持透明背景的 PNG/WebP，不能只换扩展名。

`--delivery-quality 1..100` 控制 JPEG/WebP 编码质量。一次可同时转换格式和尺寸。输出会保留原图；后续又改尺寸仍从原图交付，不累计压缩。SVG 矢量和 GIF 动画不通过这条静态位图交付流程；交付后按真实文件检查格式和尺寸。

## 中断与失败恢复

| 发生了什么 | 下一步 |
| --- | --- |
| 提交响应丢失，手头只有图片 request ID | 同一上下文 `tasks get <request-id> --json`；先核对原参数和任务/历史，不新建随机 ID 重发 |
| 等待超时、Ctrl+C、异步提交完成 | `tasks wait <task-id> --out <路径> --json`；视频加 `--kind video` |
| 生成成功，文件导出失败 | 用原任务 `tasks wait --out` 重导出；或对已知 managed path 执行 `assets export` |
| 原图成功，本地交付失败 | 读取 `data.job.id`，使用 `image deliver` 调整交付参数；不重新生成 |
| 输出文件已存在 | 选新文件名；用户明确允许替换才用 `--overwrite` |
| `unknown` / `interrupted`，或查询不到任务 | 核对原主机、CLI、工作区和历史/上游状态，结果和费用未确定前停止付费重试 |
| 格式、内容或尺寸未通过验收 | 保留结果并说明具体缺口；格式/尺寸优先本地交付，额外付费生成须在原授权范围内 |

图片成功状态是 `succeeded`，视频是 `completed`。退出码和 `ok` 都要看；新的 CLI 在交付或导出失败时返回非零退出码、`ok:false`，同时保留 `data` 中的成功原图、任务 ID、创作记录与 `outcome.nextAction`。`outcome.generation`、`delivery`、`export` 分别表示三个阶段。只检查旧后台的 `status` 不足以判断完整交付。`tasks wait --out` 只能导出已有结果，不能修复交付参数。

同一个图片 request ID 只用于同一份提交参数，改变提示词、源图、画板或交付参数会冲突。新的创作使用新 ID；原请求的去重与查询不是授权新创作。`tasks cancel` 只支持图片在提交上游前取消；视频停止轮询不会停止远端任务或计费。

## SVG / GIF 实测验证

`outputFormats` 仅是本地声明；当前连接/模型匹配的 `verifiedOutputFormats` 或 `outputVerification.status=passed` 才是实测证据。SVG/GIF 普通生成前必须已通过验证；如果已有有效记录就直接使用，不重复测试。查看 `models list --provider <id> --json` 中对应模型的能力和证据。

缺少验证时说明原因，并单独取得“可能付费测试”的明确授权。配置用 `configure_provider` 的 `outputFormats`、SVG 所需 `svgMode`/`svgModel` 等字段，再调用 `verify_image_output`（`providerId`、`outputFormat`、`acknowledgeCharges:true`）；具体结构先查 schema。连接地址、模型、凭据或生成路由变化会使旧证据失效；不对不确定的付费验证盲目重试。失败原图保留在历史中。

SVG 的两条路由必须明确选择：

- `svgMode=native`：向 Images 端点发送 SVG 扩展字段。
- `svgMode=author`：使用同一服务连接的 `svgModel` 生成并清理真实矢量源，结果有 `execution.mode=svg-author`。这是作者模型路线，不能描述为原生图片模型 SVG。

不静默切路由，不把位图嵌入 SVG 冒充矢量。SVG 不支持参考图和编辑。GIF 的 `--frames`、`--frame-duration-ms` 和尺寸按模型能力及 CLI 帮助设置；静态图、文件后缀或一次连接测试都不能证明动画/矢量格式合格。
