import { stripNormalContext } from "../shared/assistant-mode";
import { describe, expect, it, vi } from "vitest";
import { appendActivitySegment, appendReasoning, appendToolSegment, normalizeProcessSegments } from "../shared/assistant-flow";
import { mergeAssistantToolCall, settleAssistantToolCalls } from "../shared/assistant-display";

describe("assistant execution timeline", () => {
  it("retains the selected agent model while stripping creative context in normal mode", () => {
    const request = stripNormalContext({ assistantMode: "normal", agentRuntime: "codex", agentModel: "configured", instruction: "hello",
      referenceImages: [], workflowMode: "generate", currentFields: [{ label: "image model", value: "should-not-leak" }], memoryQuery: { boardId: "secret" } });
    expect(request.agentModel).toBe("configured");
    expect(request.currentFields).toEqual([]);
    expect(request.memoryQuery).toBeUndefined();
  });
  it("preserves the actual order of text, reasoning and parallel tools without duplicating tool completion", () => {
    let parts = appendReasoning([], "first", 0);
    parts = appendReasoning(parts, " thought", 0);
    parts = appendToolSegment(parts, "tool-a", 5);
    parts = appendToolSegment(parts, "tool-b", 5);
    parts = appendReasoning(parts, "second thought", 5);
    parts = appendActivitySegment(parts, "Waiting", 9);
    expect(appendToolSegment(parts, "tool-a", 12)).toBe(parts);
    expect(parts.map(part => [part.kind, part.textOffset])).toEqual([["reasoning", 0], ["tool", 5], ["tool", 5], ["reasoning", 5], ["activity", 9]]);
    expect(parts[0]).toMatchObject({ text: "first thought" });
  });
  it("bounds restored traces, text and offsets", () => {
    const parts = normalizeProcessSegments([{ id: "a", kind: "reasoning", textOffset: 30, text: "x".repeat(20_000) },
      { id: "b", kind: "tool", toolId: "t", textOffset: -10 }, { kind: "reasoning" }], 10)!;
    expect(parts).toHaveLength(2);
    expect(parts[0]).toMatchObject({ textOffset: 10, text: "x".repeat(12_000) });
    expect(parts[1]).toMatchObject({ textOffset: 10 });
  });
  it("records real tool durations and preserves the first terminal time on late events", () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(10_000);
      const started = mergeAssistantToolCall([], { id: "t", name: "mcp-tool", server: "test", status: "running" });
      vi.setSystemTime(13_000);
      const finished = mergeAssistantToolCall(started, { id: "t", name: "mcp-tool", status: "completed" });
      expect(finished[0]).toMatchObject({ startedAt: 10_000, finishedAt: 13_000, server: "test" });
      vi.setSystemTime(20_000);
      expect(mergeAssistantToolCall(finished, { id: "t", name: "mcp-tool", status: "completed" })[0].finishedAt).toBe(13_000);
      expect(settleAssistantToolCalls(started, "cancelled")?.[0]).toMatchObject({ status: "cancelled", finishedAt: 20_000 });
    } finally { vi.useRealTimers(); }
  });
});
