import { createRequire } from "node:module";
import { build } from "esbuild";

const require = createRequire(import.meta.url);
// 本地 CLI 由用户安装，宿主只需要 SDK 的 Node 入口；其余平台二进制和浏览器入口不进入应用。
await build({
  entryPoints: ["dist-electron/electron/agents/ade-claude.js"],
  outfile: "dist-electron/electron/agents/ade-claude.js",
  allowOverwrite: true, bundle: true, platform: "node", format: "esm", target: "node24",
  packages: "external", logLevel: "warning",
  plugins: [{ name: "bundle-claude-host-sdk", setup(builder) {
    builder.onResolve({ filter: /^@anthropic-ai\/claude-agent-sdk$/ }, () => ({ path: require.resolve("@anthropic-ai/claude-agent-sdk") }));
  } }]
});
