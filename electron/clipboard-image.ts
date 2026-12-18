import { clipboard, ClipboardItem } from "electron";
import type { WriteClipboardImageRequest } from "../shared/types.js";

export async function writeClipboardImage(request: WriteClipboardImageRequest): Promise<{ ok: true }> {
  if (request?.mimeType !== "image/gif" || !(request.bytes instanceof ArrayBuffer)) {
    throw new Error("剪贴板图片格式无效。");
  }
  const bytes = Buffer.from(request.bytes);
  if (bytes.byteLength < 6 || !bytes.subarray(0, 6).toString("ascii").startsWith("GIF8")) {
    throw new Error("剪贴板图片不是有效的 GIF 文件。");
  }
  await clipboard.write([
    new ClipboardItem({ "image/gif": new Blob([new Uint8Array(bytes)], { type: "image/gif" }) })
  ]);
  return { ok: true };
}
