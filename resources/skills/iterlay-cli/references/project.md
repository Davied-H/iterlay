## 项目批量交付

整套项目素材优先检查 `iterlay help` 是否包含 `project init`。在目标仓库根目录读取 .iterlay/manifest.json，缺失时用 `project init --out src/assets --json` 按项目目录初始化。先用 templates list/show 和 assets list 查找可复用项。单图或编辑继续走上面的短路径。

1. 准备任务文件，例如 `{"assets":[{"id":"hero","file":"hero.webp","prompt":"产品主视觉","size":"1600x900","fit":"contain"}]}`。每项可加 templateId。复用受管素材时用 assetPath 替代 prompt，值取 imagePath。图标加 kind 为 icon，SVG 仍需遵守实测规则。
2. 运行 `iterlay plan --input task.json --json` 核对内容与 requests。只要求规划时到此结束。已获生成授权才用 `iterlay run --plan <planPath> --json`。中断后沿用原 runId 和工作区，不重新规划整批。
3. 用 `iterlay inspect --run <runId> --json` 查看 items、错误和缓存预览。检查画面后用 `iterlay export --run <runId> --json` 交付。报告 runId 和导出位置，失败时先核对原任务。

## 项目模板与素材整理

- 先用 `project templates --json`、`project assets --query <关键词> --json` 查当前项目。模板通过 `project template-save --input rule.json` 追加版本，规则示例为 `{"name":"品牌","prompt":"线描{{主体}}","format":"webp"}`。任务项用 `{"id":"hero","file":"hero.webp","recipe":"品牌@1","vars":{"主体":"相机"}}` 固定版本，不与 templateId 混用。
- 从已有结果提取规则用 `project template-extract --run <runId> --id <素材ID> --name <名称> --prompt '沿用参考图风格表现{{主体}}'`。位图会带上原受管参考路径，生成前检查发送范围。提取只复用记录，不调用模型看图。
- 用 `project label --run <runId> --id <素材ID> --category <类别> --tags 首页,品牌` 整理素材。归档和恢复用 project archive 或 project restore，传同样的 run 和 id。查归档加 --archived。
- SVG 图标任务指定 kind 为 icon，提示词注明正方形 viewBox、统一描边和留白。已有文件可用 `icon check --input <文件> --json` 离线检查，仍需核对实际画面。

## 选择候选与跨项目交付

- 用户明确要求候选时在生成项设置 candidates（1–4），核对 requests。用 inspect 查看 choices 中的预览路径。按用户选择或明确委托的标准用 `approve --run <批次> --id <素材> --candidate <序号>` 固定交付版本。ready 为真再导出。
- 明确要求重做时用 `redo --run <批次> --id <素材> --prompt <追加要求>`，只追加一张，可能计费。保留旧候选，重新选择。超时用原 run 续接，避免重复 redo。
- 对常用线性图标可用 `icon set --names search,home,settings --size 24 --stroke-width 2 --json` 在项目中离线生成，随后 export。仅支持内置图形。自定义 SVG 模型生成沿用实测要求。
- 在来源项目用 `pack export --run <批次> --out <新目录>` 打包选定成品。目标项目用 `pack import --input <可信素材包目录>` 后按新 runId 导出。清单不携带生成提示词。

