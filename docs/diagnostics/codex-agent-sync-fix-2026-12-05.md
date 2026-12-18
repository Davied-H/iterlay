# Codex 与 Iterlay 交互修复及检查结果

2026-12-05。源码修复与隔离联调完成；main工作树，未提交、未推送，尚未替换 `/Applications/Iterlay.app`。

## 修复结论

| 范围 | 状态 | 结果 |
| --- | --- | --- |
| 版本计数 | 已修复 | 原图与本地交付文件属于同一个创作版本；真实编辑和多候选图仍保留独立版本。 |
| 旧画板兼容 | 已验证 | 依据真实任务的原图/输出映射归组；不凭同一Job ID猜测合并，不删除原图，不在读取时改写文件。 |
| 生成后刷新 | 已修复 | board-updated使用增量合并，不再强制重新打开当前画板，不清空选择、草稿、评论和视口。 |
| 并发保存 | 已修复 | 保留未保存的本地拖动、节点宽高与新连线；沿用revision冲突检测和三方合并。 |
| 输入防抖 | 已修复 | 文本、生成与视频节点在外部同步/保存前提交尚未失焦的草稿；拖动中也同步实时坐标。 |
| 任务状态 | 已修复 | 去重开始事件；成功与失败都清理编辑状态；按请求数量扣减；迟到终态不会误扣其他任务。 |
| 视图控制 | 已验证 | 后台建板和普通变更不抢当前视图；显式open/focus/fit仍可导航，定位后可继续操作。 |
| 撤销与重做 | 已修复 | 外部结果合并进本地历史快照，撤销本地操作不会删除Agent新增作品。 |
| 原图与交付 | 已验证 | 归档、导入、回收站保护、固定交付源及标注请求保留原图引用；本地交付重试不增加创作版本。 |
| Codex工具契约 | 已补齐 | 生成/编辑schema公开稳定requestId；随包Skill明确默认静默同步，按需使用视图操作。 |

## 根因与实现位置

- `shared/image-output-delivery.ts` 原先直接返回“原图、交付图”两个普通版本；前端生成控制器也重复构造这条链。现在一个创作版本用 `original` 关联模型原图，当前交付文件作为该版本的活动文件。
- `shared/image-creative-versions.ts` 和 BoardStore 处理旧画板与后处理重试。保留当前预览文件、固定原图身份和多候选图，不删除模型文件。若历史已缺失且没有可靠映射，则保守保留版本，避免误合并。
- `src/App.tsx` 的旧 `board-updated` 分支调用 `discardPending()` 和 `openBoard(forceReload)`，导致整板重开、界面重置。现由 `ExternalBoardSync` 串行合并外部快照，保留仍在进行的本地操作。
- `reconcile-board-save.ts` 原先遗漏保存期间新增的连线、节点宽高；已统一纳入合并。
- `use-debounced-node-commit.ts` 原先只有失焦/400ms计时提交，CLI触发保存时可能仍取旧文本；现在接入统一flush事件，CanvasController也报告拖动中的实时位置。
- CLI任务开始去重，结束时无论成功失败都扣减请求数量并清理编辑态；普通事件默认保留视图。新的外部状态也合并进撤销/重做历史。

## 验证证据

- 原图/交付双版本与防抖草稿问题均先运行失败的回归断言，再修复并观察通过；保留真正多版本的正向用例。
- 最终全量 Vitest：**2454通过，0失败，5跳过**。
- TypeScript：渲染器、Electron、独立CLI检查通过；改动代码ESLint与git diff --check通过。
- 生产构建：renderer、Electron/preload和CLI均通过。CanvasBoard静态入口528.2kB gzip，未放宽预算。
- 本机隔离开发环境，以与Codex相同的已安装CLI连接真实App开发后端，使用agent-browser验证5项交互：后台建板、生成期间保留输入/视口、并发任务、桌面和Codex同时生成且拖动不中断、本地撤销保留Agent结果。
- 联调使用本地固定图片服务，**5次模拟请求，真实模型调用0次**。测试浏览器与本次隔离开发服务已退出；测试画板与证据保存在隔离目录。
- 联调原始结果与截图已于 2026-12-08 按用户要求清理；以上为当时的验证记录。

## 可复查的命令

```sh
pnpm exec vitest run
pnpm run build:renderer
pnpm run build:electron
pnpm run build:cli
```

运行 `scripts/agent-sync-smoke.mjs` 需要先启动新的隔离开发服务，并经用户授权使用浏览器：

```sh
ITERLAY_BROWSER_DEV_USER_DATA="$PWD/tmp/agent-sync-check" ITERLAY_BROWSER_DEV_PORT=5196 pnpm dev
# 另一个终端，使用同一目录：
ITERLAY_AGENT_SYNC_USER_DATA="$PWD/tmp/agent-sync-check" ITERLAY_AGENT_SYNC_URL=http://127.0.0.1:5196 node scripts/agent-sync-smoke.mjs
```

## 边界与下一步

- 这是本机同一工作区内的App/CLI协同，不增加跨主机或standalone与App的数据同步。
- 同字段冲突沿用本地未保存修改优先；远端删除不会被陈旧快照复活。没有宣称支持任意多端实时协作协议。
- 未调用真实付费图片/视频模型，视频链路属于自动回归覆盖；未验证升级后安装版的真实供应商调用。
- 当前本机安装版仍是旧程序。下一步应打包更新本机App并重启一次，之后常规CLI生成不再触发整板重开。此次没有替换正在使用的安装版或发布新版本。

## 2026-12-06 安装版收尾

源码已构建为 0.1.71，生成 release/mac-arm64/Iterlay.app，完成本地 ad-hoc 签名并替换 /Applications/Iterlay.app；签名校验、CLI status、35 个画板读取和画板库窗口检查通过。包体审计仍显示 App 约 392.90 MiB、ASAR 约 139.23 MiB，超过项目预算；该问题未在本轮扩大范围处理。原安装版备份位于 /Users/dong/Library/Application Support/Iterlay-install-backups/20261206-agent-ledger/Iterlay.app。
