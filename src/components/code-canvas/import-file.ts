import type { CanvasFramework } from "@shared/types";
import { CANVAS_CODE_LIMIT, CANVAS_FILE_BYTE_LIMIT } from "@shared/code-canvas";

export function isCanvasCodeFile(file: Pick<File, "name" | "type">): boolean {
  return /\.(?:html?|jsx|tsx|vue|[cm]?js|ts|css)$/iu.test(file.name)
    || ["text/html", "application/xhtml+xml"].includes(file.type);
}

export async function readCanvasCodeFile(file: File): Promise<{ title: string; framework: CanvasFramework; code: string }> {
  if (file.size > CANVAS_FILE_BYTE_LIMIT) throw new Error(`文件 ${file.name} 超出 Canvas 代码长度限制（最多 ${CANVAS_CODE_LIMIT.toLocaleString()} 字符）`);
  let code = await file.text();
  let framework: CanvasFramework = /\.vue$/iu.test(file.name) ? "vue"
    : /\.(?:jsx|tsx|[cm]?js|ts)$/iu.test(file.name) ? "react" : "html";
  if (/\.css$/iu.test(file.name)) code = `<style>\n${code.replace(/<\/style/giu, "<\\/style")}\n</style>`;
  if (["text/html", "application/xhtml+xml"].includes(file.type) || /\.html?$/iu.test(file.name)) framework = "html";
  if (code.length > CANVAS_CODE_LIMIT) throw new Error(`文件 ${file.name} 超出 Canvas 代码长度限制（最多 ${CANVAS_CODE_LIMIT.toLocaleString()} 字符）`);
  return { title: file.name || "Canvas", framework, code };
}
