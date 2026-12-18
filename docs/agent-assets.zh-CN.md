# Iterlay 的下一步 · 让 Coding Agent 管理项目视觉素材

开发者在代码仓库提出需求，Agent 查找模板和素材、创建计划、执行和检查，最后把文件交给项目。桌面端负责查看候选、比较版本和调整方向。独立 CLI 可在没有桌面的环境工作。

## 首版的使用方式

在目标项目根目录执行。使用包含这些命令的源码构建版。首次初始化时可增加 `--board`、`--template`、`--provider`、`--model`。未指定时沿用当前工作区的默认画板及图片服务。只在可信项目运行，先检查计划中的提示词、素材来源和目标目录。

```sh
iterlay project init --out src/assets/marketing --style "深蓝线条、米色背景" --json
iterlay plan --input task.json --json
```

示例 task.json

```json
{
  "assets": [
    {"id":"hero","file":"hero.webp","prompt":"横幅，展示团队一起整理设计素材","size":"1600x900","fit":"contain"},
    {"id":"search","kind":"icon","file":"search.svg","prompt":"24×24 正方形放大镜，单色描边，使用路径"}
  ]
}
```

计划返回 requests（预计生成项数）、runId 和 planPath。计划阶段离线，不检测远端模型能力。执行前核对 SVG 服务实测记录。run 会逐项调用配置的模型，可能计费。下列变量使用同一次计划返回值。

```sh
iterlay run --plan "$planPath" --json
iterlay inspect --run "$runId" --json
iterlay export --run "$runId" --json
```

- **项目**在 .iterlay/manifest.json 记录名称、默认目录、风格及可选服务、模型、画板和模板 ID。编辑后只影响新计划。工作区 ID 和路径可能无法跨机器使用。不要保存密钥。
- **模板**沿用 templates list/show/create/update。单项 templateId 优先于项目默认值。执行时读取生成模板，记录规则摘要。计划没有冻结模板正文。项目 style 和单项 prompt 一起传给模型。
- **素材包**由一个计划里的 1–128 项组成。id 使用字母、数字、下划线或短横线，file 使用不带目录的唯一文件名。复用旧素材时把 prompt 换成 assets list 返回的 assetPath 值（取条目的 imagePath），保留原始格式和尺寸，不调用生成模型。每项只交付一个文件。
- **任务**在 .iterlay/runs 下保存计划、状态、素材缓存及导出历史。初始化默认忽略 runs。inspect 离线检查缓存摘要，查看 items 中的来源、任务编号、尺寸、错误及预览路径。导出前人工或由 Agent 查看画面，ready 仅表示文件检查通过。
- **图片与图标**按扩展名交付 png、jpg、jpeg、webp 或 svg。位图 size 使用宽x高，fit 可用 scale、cover、contain。SVG 使用现有模型通道及静态清洗，拒绝嵌图，size 仅校验。kind 为 icon 时要求正方形。描边、留白及小尺寸辨识度仍需目视检查。

## 中断和恢复

保持原工作区参数。run 可传同一 runId，已成功项直接复用，损坏缓存从原素材恢复。请求发出后只查询原任务，错误或状态未知时核对 requestId、jobId 及历史。交付失败用 image deliver 单独恢复。确认失败后只为缺项建立新计划。整批通过才能 export，可用 --out 选择项目内新目录。同名同内容跳过，不同内容拒绝覆盖。磁盘写入中断可重试。

## 项目模板与素材管理

在项目根目录保存 rule.json。项目模板使用 recipe 字段，优先于项目默认的 App 模板。两者分别管理。每次保存同名模板都会新增版本。

```json
{"name":"品牌插图","prompt":"米白背景，用深蓝线条表现{{主体}}","kind":"image","format":"webp","size":"800x600","fit":"contain"}
```

```sh
iterlay project template-save --input rule.json --json
iterlay project templates --name 品牌插图 --json
```

在 task.json 中指定版本。省略 @1 时取规划时的最新版。变量须完整填写，计划会保存展开的提示词和输出规格。参考图可通过 referencePaths 指定最多四个受管位图路径。路径依赖原工作区，计划不会复制参考图文件。使用模板前核对参考图是否适合发送给当前模型。

```json
{"assets":[{"id":"hero","file":"hero.webp","recipe":"品牌插图@1","vars":{"主体":"相机"}}]}
```

从已完成的项目素材提取模板时，默认沿用素材提示词、格式与尺寸，位图还会附上受管参考图。可用 --prompt 自定变量规则。此过程在本地完成，不分析像素内容。归档仅改变项目搜索可见性，已有文件、导出和画板保持原样。

```sh
iterlay project template-extract --run "$runId" --id hero --name 首页 --prompt '沿用参考图风格绘制{{主体}}' --json
iterlay project label --run "$runId" --id hero --category 官网 --tags 品牌,首页 --json
iterlay project assets --query 品牌 --category 官网 --json
iterlay project archive --run "$runId" --id hero --json
iterlay project assets --archived --json
iterlay project restore --run "$runId" --id hero --json
iterlay icon check --input search.svg --json
```

项目模板、参考路径和标签存放在 .iterlay/library.json。提交前检查内容是否适合共享。项目搜索仅涵盖当前项目已通过缓存校验的批次素材。全工作区查询继续使用 assets list。

SVG 图标使用 kind 为 icon、扩展名为 svg 的任务。提示词建议写明 0 0 24 24 的 viewBox、统一 2 单位描边、留白和主题。检查要求正方形、原点为零的正方形 viewBox、矢量图形和统一的显式正数描边宽度。静态检查不能判断实际视觉效果。

## 候选与交付

生成项可填写 `"candidates": 2`，每项 1–4 张，每张独立提交，requests 包含所有候选。单张默认选中。多张请先用 inspect 查看 items[].choices 的 cache 和 candidate。complete 表示所有候选已成功，ready 表示每项已选定且校验成功。部分候选失败仍可选用成功版本。

```sh
iterlay inspect --run "$runId" --json
iterlay approve --run "$runId" --id hero --candidate 2 --json
iterlay redo --run "$runId" --id hero --prompt "背景改成深蓝" --json
```

redo 会按原计划追加一张，可能计费。新要求附在原提示词之后，不自动引用先前图片。只清除该项的选择，保留旧候选。重做后重新 approve，序号从 1 开始。超时后用原 run 查询续接。已交付过不同内容时请导出到新目录。

## 本地线性图标与跨项目复用

```sh
iterlay icon set --names search,home,settings,download,upload,plus --size 24 --stroke-width 1.75 --color '#2463EB' --json
iterlay pack export --run "$runId" --out bundles/ui --json
```

在已初始化的项目中执行，runId 取 icon set 返回值。另支持 user、menu、check、close、arrow-right、heart。统一使用 24 单位坐标系，默认 currentColor。命令使用内置矢量路径，不请求模型。

将整个目录带到目标项目，使用导入返回的新 runId 导出。

```sh
iterlay pack import --input bundles/ui --json
iterlay export --run "$newRunId" --out public/icons --json
```

目录包含选定文件与 pack.json，记录来源批次、序号、尺寸和 SHA-256。清单不含提示词、工作区路径和密钥。单个导入文件上限 32 MiB，合计上限 256 MiB。摘要用于检测损坏，请使用可信来源。保留原包用于恢复本地缓存。

## 回归验证

构建 CLI 后运行 `node scripts/cli-standalone-smoke.mjs` 检查模拟生成、重做与导入。安装官网依赖后运行 `node scripts/cli-project-web-smoke.mjs`，在临时目录验证跨项目导入、官网生产构建与文件一致性。

## 自动发现与本地选图

在 Web 项目根目录运行 `iterlay project detect --json`，无需初始化。它在常见源码目录中统计样式表中的十六进制颜色、首选字体和图片目录。最多扫描 5000 个条目、100 个样式文件，跳过符号链接。统计结果用于辅助判断，无法得知运行时主题。

已初始化的项目可运行 `iterlay project recommend --query "官网首页插图" --json`。按关键词匹配最新版模板和已选定、未归档的素材，各返回最多五项及匹配词。结果取自本地记录。

运行 `iterlay preview --run "$runId" --json`，打开返回的 html 文件。图片从同目录加载，请保留整个批次目录。每项选一张，下载清单交给 Agent 执行 `iterlay approve --run "$runId" --input 选择清单.json --json`。任何一项的批次、编号或摘要不符时都不会写入选择。确认 ready 后执行 export。
