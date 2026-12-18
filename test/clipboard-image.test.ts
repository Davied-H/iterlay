import { beforeEach, describe, expect, it, vi } from "vitest";
import { writeClipboardImage } from "../electron/clipboard-image.js";

const mocks = vi.hoisted(() => ({ write: vi.fn() }));

vi.mock("electron", () => ({
  clipboard: { write: mocks.write },
  ClipboardItem: class {
    constructor(readonly items: Record<string, Blob>) {}
  }
}));

const gif = new TextEncoder().encode("GIF89a原始动画数据");
const request = () => ({ mimeType: "image/gif" as const, bytes: gif.slice().buffer });

describe("原生 GIF 剪贴板", () => {
  beforeEach(() => { mocks.write.mockReset(); });

  it("保留 GIF 原始字节，并等待系统写入完成后才返回成功", async () => {
    let complete!: () => void;
    mocks.write.mockReturnValue(new Promise<void>((resolve) => { complete = resolve; }));
    let finished = false;
    const operation = writeClipboardImage(request()).then((result) => { finished = true; return result; });
    const [item] = mocks.write.mock.calls[0][0] as { items: Record<string, Blob> }[];
    const blob = item.items["image/gif"];
    expect(blob.type).toBe("image/gif");
    expect(new Uint8Array(await blob.arrayBuffer())).toEqual(gif);
    expect(finished).toBe(false);
    complete();
    await expect(operation).resolves.toEqual({ ok: true });
  });

  it("将系统写入失败传递给调用方", async () => {
    const error = new Error("系统剪贴板不可用");
    mocks.write.mockRejectedValue(error);
    await expect(writeClipboardImage(request())).rejects.toBe(error);
  });

  it.each([
    { ...request(), mimeType: "image/png" },
    { mimeType: "image/gif", bytes: gif },
    undefined
  ])("拒绝格式无效的请求，不修改系统剪贴板", async (input) => {
    await expect(writeClipboardImage(input as Parameters<typeof writeClipboardImage>[0])).rejects.toThrow("剪贴板图片格式无效");
    expect(mocks.write).not.toHaveBeenCalled();
  });

  it.each(["GIF", "PNG89a"])("拒绝不含 GIF 头部的数据 %s", async (header) => {
    await expect(writeClipboardImage({ mimeType: "image/gif", bytes: new TextEncoder().encode(header).buffer })).rejects.toThrow("不是有效的 GIF");
    expect(mocks.write).not.toHaveBeenCalled();
  });
});
