import { generationHarness } from "./helpers/generation-fixture";
import { describe, expect, it, vi } from "vitest";
import type { BoardConnection } from "../shared/types";
import { createMissingGenerationOutputConnections } from "../src/lib/generation-output-connections";

describe("generation output connections", () => {
  it("connects pending character outputs immediately without creating duplicates", () => {
    const existing: BoardConnection[] = [{
      id: "existing",
      source: "character",
      target: "image-a",
      kind: "visual"
    }];
    let nextId = 0;
    const additions = createMissingGenerationOutputConnections({
      sourceId: "character",
      targetIds: ["image-a", "image-b", "image-b"],
      existing,
      label: "角色形象",
      idFactory: () => `connection-${++nextId}`
    });

    expect(additions).toEqual([expect.objectContaining({
      id: "connection-1",
      source: "character",
      target: "image-b",
      sourceHandle: "system-output",
      targetHandle: "system-input",
      kind: "visual",
      label: "角色形象"
    })]);
  });
});

it("提交时立即连接每个占位卡，部分成功后只保留实际结果线", async () => {
  const h = generationHarness(false);
  h.workflowNodesRef.current.push({ id: "gen", type: "generation", x: 0, y: 0 });
  const pending = h.generate(undefined, { generationNodeId: "gen", n: 2 });
  await vi.waitFor(() => expect(h.generateImage).toHaveBeenCalledOnce());
  const edges = h.canvasStateRef.current.connections;
  expect(h.setCanvasConnectionsVersion).toHaveBeenCalledOnce();
  expect(edges).toHaveLength(2);
  expect(edges.map(edge => edge.target)).toEqual(h.setImages.mock.calls[0][0].slice(0, 2).map((image: { id: string }) => image.id));
  h.completion.resolve({ job: { id: "job" }, images: [{ path: "a.png", dataUrl: "data:image/png;base64,AA==" }] });
  const outputs = await pending;
  expect(outputs[0].id).toBe(edges[0].target);
  expect(h.canvasStateRef.current.connections).toEqual([edges[0]]);
});

it("生成失败后移除占位连线，不影响以前的结果", async () => {
  const h = generationHarness(false);
  h.workflowNodesRef.current.push({ id: "gen", type: "generation", x: 0, y: 0 });
  const previous = { id: "previous", source: "gen", target: "edit" };
  h.canvasStateRef.current.connections.push(previous);
  h.generateImage.mockRejectedValueOnce(new Error("生成失败"));
  expect(await h.generate(undefined, { generationNodeId: "gen" })).toEqual([]);
  expect(h.canvasStateRef.current.connections).toEqual([previous]);
  expect(h.setCanvasConnectionsVersion).toHaveBeenCalledTimes(2);
});
