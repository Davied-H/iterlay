import { CANVAS_CODE_LIMIT } from "../shared/code-canvas";
import { describe, expect, it } from "vitest";
import { isCanvasCodeFile, readCanvasCodeFile } from "@/components/code-canvas/import-file";

describe("前端文件导入Canvas", () => {
  it.each([["page.HTML", "html"], ["index.htm", "html"], ["App.jsx", "react"], ["App.tsx", "react"], ["App.vue", "vue"], ["app.js", "react"], ["app.ts", "react"]])("%s保留原始代码并选择%s", async (name, framework) => {
    const file = new File(["original source"], name);
    expect(isCanvasCodeFile(file)).toBe(true);
    expect(await readCanvasCodeFile(file)).toEqual({ title: name, framework, code: "original source" });
  });
  it("识别HTML MIME，样式文件封装为HTML，其他文件不接管", async () => {
    expect(isCanvasCodeFile(new File(["hi"], "untitled", { type: "text/html" }))).toBe(true);
    expect(isCanvasCodeFile(new File(["hi"], "notes.txt"))).toBe(false);
    expect(isCanvasCodeFile(new File(["hi"], "image.png", { type: "image/png" }))).toBe(false);
    expect((await readCanvasCodeFile(new File(["body {color:red}"], "style.css"))).code).toContain("<style>\nbody {color:red}");
  });
  it("超限文件拒绝导入，原始读取失败保留错误", async () => {
    await expect(readCanvasCodeFile(new File(["x".repeat(CANVAS_CODE_LIMIT + 1)], "large.html"))).rejects.toThrow("长度限制");
    const file = new File([""], "bad.html");
    Object.defineProperty(file, "text", { value: async () => { throw new Error("读取失败"); } });
    await expect(readCanvasCodeFile(file)).rejects.toThrow("读取失败");
  });
});
