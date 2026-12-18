import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { workspaceFixture } from "./helpers/workspace-fixture";

const dataUrl = "data:image/png;base64,AQID";

describe("参考图复用", () => {
  it("查找已存在的引用只返回路径，不导入或发出画板变更事件", async () => {
    const f = workspaceFixture();
    f.mocks.readAssetDataUrl.mockResolvedValue(dataUrl);
    const sha256 = createHash("sha256").update(Buffer.from([1, 2, 3])).digest("hex");
    expect(await f.commands.call("resolve_image_reference", { boardId: "board", sha256 })).toEqual({ path: "/managed/source.png" });
    expect(f.mocks.importUploadedImage.mock.calls.length).toBe(0);
    expect(f.mocks.appendBoardNodes.mock.calls.length).toBe(0);
    expect(f.emit.mock.calls.length).toBe(0);
  });

  it("未找到引用时返回null，由调用方决定是否导入", async () => {
    const f = workspaceFixture();
    const sha256 = createHash("sha256").update(Buffer.from([1, 2, 3])).digest("hex");
    expect(await f.commands.call("resolve_image_reference", { boardId: "board", sha256 })).toEqual({ path: null });
    expect(f.mocks.importUploadedImage.mock.calls.length).toBe(0);
  });

  it("无效引用查询在读取或写入素材之前失败", async () => {
    const f = workspaceFixture();
    await expect(f.commands.call("resolve_image_reference", { boardId: "board", sha256: "invalid" })).rejects.toThrow("SHA-256");
    expect(f.mocks.readAssetDataUrl.mock.calls.length).toBe(0);
    expect(f.mocks.importUploadedImage.mock.calls.length).toBe(0);
  });

  it("复用历史版本原图，同时跳过失效文件", async () => {
    const f = workspaceFixture();
    f.mocks.getBoard.mockResolvedValue({ id: "board", nodes: [{ id: "image", imagePath: "/missing.png", x: 0, y: 0,
      versions: [{ imagePath: "/other.png", original: { imagePath: "/original.png" } }] }] });
    f.mocks.readAssetDataUrl.mockImplementation(async file => {
      if (file === "/missing.png") throw new Error("ENOENT");
      return file === "/original.png" ? dataUrl : "data:image/png;base64,BAUG";
    });
    expect(await f.commands.call("import_image", { boardId: "board", dataUrl, reuseExisting: true })).toEqual({ path: "/original.png" });
    expect(f.mocks.importUploadedImage.mock.calls.length).toBe(0);
    expect(f.mocks.appendBoardNodes.mock.calls.length).toBe(0);
  });

  it("内容不同就正常导入，不凭文件名或画板节点数量去重", async () => {
    const f = workspaceFixture();
    f.mocks.importUploadedImage.mockResolvedValue({ path: "/new.png" });
    expect(await f.commands.call("import_image", { boardId: "board", dataUrl, reuseExisting: true })).toEqual({ path: "/new.png" });
    expect(f.mocks.importUploadedImage).toHaveBeenCalledOnce();
    expect(f.mocks.appendBoardNodes).toHaveBeenCalledWith("board", [expect.objectContaining({ imagePath: "/new.png", source: "upload" })]);
  });

  it("显式导入素材保留用户创建重复节点的能力", async () => {
    const f = workspaceFixture();
    f.mocks.importUploadedImage.mockResolvedValue({ path: "/new.png" });
    await f.commands.call("import_image", { boardId: "board", dataUrl });
    await f.commands.call("import_image", { boardId: "board", dataUrl });
    expect(f.mocks.importUploadedImage).toHaveBeenCalledTimes(2);
    expect(f.mocks.appendBoardNodes).toHaveBeenCalledTimes(2);
  });

  it("失效画板在写文件前报错", async () => {
    const f = workspaceFixture();
    f.mocks.getBoard.mockResolvedValue(null);
    await expect(f.commands.call("import_image", { boardId: "deleted", dataUrl, reuseExisting: true })).rejects.toThrow("画板不存在");
    expect(f.mocks.importUploadedImage.mock.calls.length).toBe(0);
  });
});
