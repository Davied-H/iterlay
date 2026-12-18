export type AssistantProcessSegment =
  | { id: string; kind: "reasoning"; textOffset: number; text: string }
  | { id: string; kind: "activity"; textOffset: number; label: string }
  | { id: string; kind: "tool"; textOffset: number; toolId: string };

/** Offsets refer to streamed text, keeping reasoning and tools at their actual position. */
export function appendReasoning(segments: AssistantProcessSegment[] = [], delta: string, textOffset: number): AssistantProcessSegment[] {
  const last = segments.at(-1);
  const remaining = Math.max(0, 12_000 - segments.reduce((n, part) => n + (part.kind === "reasoning" ? part.text.length : 0), 0));
  const text = delta.slice(0, remaining);
  if (!text) return segments;
  if (last?.kind === "reasoning" && last.textOffset === textOffset) return [...segments.slice(0, -1), { ...last, text: last.text + text }];
  if (segments.length >= 200) return segments;
  return [...segments, { id: crypto.randomUUID(), kind: "reasoning", text, textOffset }];
}

export function appendToolSegment(segments: AssistantProcessSegment[] = [], toolId: string, textOffset: number): AssistantProcessSegment[] {
  if (segments.some(part => part.kind === "tool" && part.toolId === toolId) || segments.length >= 200) return segments;
  return [...segments, { id: `tool:${toolId}`, kind: "tool", toolId, textOffset }];
}

export function appendActivitySegment(segments: AssistantProcessSegment[] = [], label: string, textOffset: number): AssistantProcessSegment[] {
  const last = segments.at(-1);
  if (segments.length >= 200 || !label.trim() || (last?.kind === "activity" && last.label === label)) return segments;
  return [...segments, { id: crypto.randomUUID(), kind: "activity", label: label.slice(0, 2000), textOffset }];
}

export function normalizeProcessSegments(value: unknown, contentLength: number): AssistantProcessSegment[] | undefined {
  if (!Array.isArray(value)) return undefined;
  let previousOffset = 0;
  let remaining = 12_000;
  return value.slice(0, 200).flatMap((raw): AssistantProcessSegment[] => {
    if (!raw || typeof raw !== "object" || typeof raw.id !== "string" || !Number.isSafeInteger(raw.textOffset)) return [];
    const textOffset = Math.max(previousOffset, Math.min(contentLength, Math.max(0, raw.textOffset)));
    previousOffset = textOffset;
    const base = { id: raw.id.slice(0, 128), textOffset };
    if (raw.kind === "activity" && typeof raw.label === "string") return [{ ...base, kind: "activity", label: raw.label.slice(0, 2000) }];
    if (raw.kind === "tool" && typeof raw.toolId === "string") return [{ ...base, kind: "tool", toolId: raw.toolId.slice(0, 256) }];
    if (raw.kind === "reasoning" && typeof raw.text === "string") {
      const text = raw.text.replaceAll("\u0000", "").slice(0, remaining); remaining -= text.length;
      return text ? [{ ...base, kind: "reasoning", text }] : [];
    }
    return [];
  });
}
