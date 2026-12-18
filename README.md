# Iterlay

免费开源的 AI 创作工具，在一张画布上生成、编辑和整理图片与视频，也可以通过 CLI 交给 Coding Agent 操作。画板与素材保存在本机，模型调用由你选择的供应商计费。

[English](README.en.md) · [官网](https://davied-h.github.io/iterlay/zh/) · [下载安装包](https://github.com/Davied-H/iterlay/releases)

![Iterlay 桌面 App：在同一画板中整理现代咖啡品牌海报](docs/assets/readme/iterlay-desktop.png)

## 通过 Coding Agent 快速安装

把下面这段话发给 Codex、Claude Code 或其他 Coding Agent：

```text
帮我安装 Iterlay：https://github.com/Davied-H/iterlay
先读取 README 和 cli/README.md，检查当前系统与已有安装。
有桌面环境时，下载 Releases 中适合当前系统和架构的 App 安装包，
安装后运行 iterlay add --agent <当前 Agent 的 ID> 安装 iterlay-cli Skill。
没有对应安装包或只需要 CLI 时，按 README 的「仅安装 CLI」从源码安装。
完成后检查 CLI、Skill 和连接状态；缺少模型配置时告诉我需要补什么，不自动生成图片。
```

装好后，Codex 输入 `$iterlay-cli`，Claude Code 输入 `/iterlay-cli`，再描述要生成、修改或导出的素材。

## 手动安装

1. 从 [Releases](https://github.com/Davied-H/iterlay/releases) 下载适合系统和架构的安装包，安装并打开 Iterlay。可用平台以发布附件为准。
2. 在设置中添加模型供应商、API Key 和模型，或使用 Codex 账号授权。
3. 创建画板，导入参考图或输入提示词，开始生成和编辑。

需要连接 Coding Agent 时，在 **设置 → Coding Agent** 安装 Skill，或在终端运行：

```bash
npx iterlay add --agent codex
# Claude Code 用户改用：npx iterlay add --agent claude-code
```

App 首次启动会自动安装随包 CLI，旧终端可能需要重开。安装 Skill 的命令需要 Node.js 22.12+。

## 仅安装 CLI

不需要 App 或 Electron，适用于终端和无桌面服务器。需要 Git、Node.js **22.12+** 和 npm。当前独立运行能力尚未发布到 npm，请从包含此功能的源码构建：

```bash
git clone https://github.com/Davied-H/iterlay.git
cd iterlay
npm ci --prefix cli
npm run build --prefix cli
npm install -g ./cli
iterlay status --standalone --json
```

本地目录安装会链接到源码，请保留该目录。配置图片模型后即可生成（先在本机设置 `OPENAI_API_KEY` 环境变量）：

```bash
iterlay providers set --standalone --kind image --provider images \
  --base-url https://api.openai.com --model gpt-image-1 \
  --api-key-env OPENAI_API_KEY --default --json
iterlay image generate --standalone --prompt "极简咖啡杯插画" --out ./cup.png --json
```

CLI 可用 `iterlay add --agent codex` 安装 Skill。独立模式使用单独的工作区，不会自动同步 App 的配置、授权和画板；`--standalone` 可明确指定此模式。后台托管、打包安装与更多命令见 [独立运行指南](docs/cli-standalone.md) 和 [CLI 文档](cli/README.md)。

## 已开发功能

以下为当前源码已实现的功能，旧安装包可能尚未包含；生成能力取决于所选供应商与模型。

| 分类 | 主要功能 |
| --- | --- |
| 画板 | 无限画布，图片、文字、便签、链接和 Canvas 节点，连线布局，多画板管理与自动保存 |
| 图片 | AI 生成与编辑，参考图、蒙版、版本对比，原图保留与本地尺寸、格式处理 |
| 视频 | 文生视频、图生视频，任务跟踪，序列编辑与 MP4 导出 |
| 素材 | 素材库与模板，切图，图片、ZIP 和画板包导入导出 |
| Coding Agent | 通过 CLI 与 Codex、Claude Code 协作，生成、编辑和管理画板，支持独立后台 |
| 设置与扩展 | 多模型供应商，本地存储，中英文与主题，工具插件及实验功能 |

详细说明：[完整功能清单](docs/features.zh-CN.md) · [使用与常见问题](docs/usage.zh-CN.md) · [创作流程与案例](docs/creative-workflow.zh-CN.md) · [产品故事](docs/product-story.zh-CN.md) · [开发与打包](docs/development.zh-CN.md) · [社区与许可证](docs/community.zh-CN.md)

[MIT 许可证](LICENSE) · [第三方说明](THIRD_PARTY_NOTICES.md)
