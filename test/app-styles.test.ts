import { globSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import postcss from "postcss";
import { expect, it } from "vitest";

it("应用和内置插件的样式均可解析，且没有重复的声明", () => {
  const files = globSync(["src/**/*.css", "plugins/*/src/**/*.css"]);
  expect(files).toContain("src/styles.css");
  const duplicates: string[] = [];
  for (const file of files) {
    const sheet = postcss.parse(readFileSync(file, "utf8"), { from: resolve(file) });
    sheet.walkRules((rule) => {
      const seen = new Set<string>();
      for (const node of rule.nodes) {
        if (node.type !== "decl") continue;
        // 不同值可能是浏览器兼容写法，只检查完全相同的声明。
        const key = JSON.stringify([node.prop, node.value, !!node.important]);
        if (seen.has(key)) duplicates.push(`${file}:${node.source?.start?.line} ${node.prop}`);
        seen.add(key);
      }
    });
  }
  expect(duplicates).toEqual([]);
});

it("应用入口加载全部全局样式并保留 Tailwind 指令", () => {
  const sheet = postcss.parse(readFileSync("src/styles.css", "utf8"));
  const imports: string[] = [];
  sheet.walkAtRules("import", (rule) => {
    imports.push(resolve("src", rule.params.replace(/["']/g, "")));
  });
  expect(imports.sort()).toEqual(globSync("src/styles/*.css").map((file) => resolve(file)).sort());
  const layers: string[] = [];
  postcss.parse(readFileSync("src/styles/00-foundation.css", "utf8")).walkAtRules("tailwind", (rule) => {
    layers.push(rule.params);
  });
  expect(layers).toEqual(["base", "components", "utilities"]);
});
