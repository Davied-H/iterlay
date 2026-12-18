import { readFile, mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { readCanvasCodeFile } from "@/components/code-canvas/import-file";
import { CANVAS_CODE_LIMIT } from "../shared/code-canvas";
import { normalizeBoardNode, type CanvasNodeWriteInput } from "../shared/contracts/board";
import { BoardStore } from "../electron/storage/board-store";
import { buildBoardArchive, parseBoardArchive } from "../electron/board-archive";
import { listWorkspaceTools } from "../electron/workspace-tools";
import { workspaceFixture } from "./helpers/workspace-fixture";

describe("大型Canvas文件", () => {
  it("超过旧上限的完整HTML导入、保存、重开、工具更新及画板包往返不丢代码", async () => {
    const code = process.env.ITERLAY_LARGE_CANVAS_FIXTURE
      ? await readFile(process.env.ITERLAY_LARGE_CANVAS_FIXTURE, "utf8")
      : `<!doctype html><html><body><main>完整页面</main><!--${"x".repeat(1_000_000)}--></body></html>`;
    const imported = await readCanvasCodeFile(new File([code], "page.html", { type: "text/html" }));
    expect(imported.code).toBe(code);
    expect(code.length).toBeGreaterThan(100_000);
    const directory = await mkdtemp(path.join(os.tmpdir(), "iterlay-large-canvas-"));
    try {
      const store = new BoardStore(directory);
      const board = await store.createBoard("大型HTML回归");
      const f = workspaceFixture();
      f.mocks.writeCanvasNode.mockImplementation(async input => store.writeCanvasNode(input as CanvasNodeWriteInput));
      await f.commands.call("create_canvas", { boardId: board.id, ...imported });
      const reopened = await new BoardStore(directory).getBoard(board.id);
      const node = reopened!.nodes[0];
      expect(node).toMatchObject({ type: "canvas", code });
      const updated = `${code}\n<!-- updated -->`;
      await f.commands.call("update_canvas", { boardId: board.id, nodeId: node.id, expectedCode: code, framework: "html", code: updated });
      const saved = (await new BoardStore(directory).getBoard(board.id))!;
      expect(saved.nodes[0]).toMatchObject({ code: updated });
      const archive = await parseBoardArchive(await buildBoardArchive(saved, [], "test"));
      expect(archive.board.nodes[0]).toMatchObject({ type: "canvas", code: updated });
    } finally { await rm(directory, { recursive: true, force: true }); }
  });

  it("存储与工具共享新边界，超限仍拒绝，普通提示词上限保持独立", async () => {
    const base = { id: "canvas", type: "canvas", framework: "html", x: 0, y: 0 };
    expect(normalizeBoardNode({ ...base, code: "x".repeat(CANVAS_CODE_LIMIT) })).not.toBeNull();
    expect(normalizeBoardNode({ ...base, code: "x".repeat(CANVAS_CODE_LIMIT + 1) })).toBeNull();
    for (const name of ["create_canvas", "update_canvas"]) {
      const tool = listWorkspaceTools().find(item => item.name === name)!;
      expect((tool.inputSchema as { properties: { code: { maxLength: number } } }).properties.code.maxLength).toBe(CANVAS_CODE_LIMIT);
    }
    await expect(workspaceFixture().commands.call("generate_image", { boardId: "board", prompt: "x".repeat(100_001) })).rejects.toThrow("100000 字符");
  });
});
