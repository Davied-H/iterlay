import type { ReactNode } from "react";
import type { AssistantProcessSegment } from "@shared/assistant-flow";
import type { AssistantToolCall } from "@shared/assistant-display";
import { AssistantResponse } from "./AssistantMessage";
import { AssistantProcessDetails } from "./AssistantMessageDetails";

export function AssistantMessageFlow({ content, segments, calls = [], reasoningSummary, activitySteps, streaming, statusLabel }: {
  content: string; segments?: AssistantProcessSegment[]; calls?: AssistantToolCall[];
  reasoningSummary?: string; activitySteps?: string[]; streaming?: boolean; statusLabel?: string;
}): React.ReactElement {
  if (!segments?.length) return <>
    {content.trim() ? <AssistantResponse content={content} streaming={streaming} /> : null}
    <AssistantProcessDetails collapseOnFinish reasoningSummary={reasoningSummary} activitySteps={activitySteps} calls={calls} streaming={streaming} statusLabel={statusLabel} />
  </>;
  let offset = 0;
  const flow: ReactNode[] = [];
  const groups: { offset: number; parts: AssistantProcessSegment[] }[] = [];
  for (const part of segments) {
    const last = groups.at(-1);
    if (last?.offset === part.textOffset) last.parts.push(part);
    else groups.push({ offset: part.textOffset, parts: [part] });
  }
  for (const [index, group] of groups.entries()) {
    const end = Math.max(offset, Math.min(content.length, group.offset));
    const text = content.slice(offset, end);
    if (text.trim()) flow.push(<AssistantResponse key={`text:${group.parts[0].id}`} content={text} />);
    offset = end;
    const groupCalls = group.parts.flatMap(part => part.kind === "tool" ? calls.filter(call => call.id === part.toolId) : []);
    const thoughts = group.parts.flatMap(part => part.kind === "reasoning" ? [part.text] : []).join("\n");
    const steps = group.parts.flatMap(part => part.kind === "activity" ? [part.label] : []);
    flow.push(<AssistantProcessDetails collapseOnFinish key={group.parts[0].id} orderedSegments={group.parts} calls={groupCalls}
      reasoningSummary={thoughts} activitySteps={steps} reasoningOnly={Boolean(thoughts && !groupCalls.length && !steps.length)}
      streaming={Boolean(streaming && index === groups.length - 1 && offset === content.length)} statusLabel={statusLabel} />);
  }
  if (content.slice(offset).trim()) flow.push(<AssistantResponse key="text:tail" content={content.slice(offset)} streaming={streaming} />);
  if (streaming && offset < content.length && !calls.some(call => call.status === "running")) flow.push(<AssistantProcessDetails key="status" streaming statusLabel={statusLabel} />);
  const shown = new Set(segments.filter(segment => segment.kind === "tool").map(segment => segment.toolId));
  const extra = calls.filter(call => !shown.has(call.id));
  if (extra.length) flow.push(<AssistantProcessDetails key="extra-tools" calls={extra} />);
  return <div className="assistant-message-flow">{flow}</div>;
}
