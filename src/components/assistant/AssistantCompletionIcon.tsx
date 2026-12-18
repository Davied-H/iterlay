import { useLayoutEffect, useRef, useState } from "react";
import type { AssistantToolCall } from "@shared/assistant-display";
import "./assistant-completion-icon.css";

/** 仅观察到运行→完成时播放勾选，恢复历史或展开列表时保持静态。 */
export function AssistantCompletionIcon({ status }: { status: AssistantToolCall["status"] }): React.ReactElement {
  const previous = useRef(status);
  const [animate, setAnimate] = useState(false);
  useLayoutEffect(() => {
    if (status === "completed" && previous.current === "running") setAnimate(true);
    else if (status !== "completed") setAnimate(false);
    previous.current = status;
  }, [status]);
  return <span className="assistant-completion-icon" data-completion-state={status} data-completion-animate={animate} aria-hidden="true"
    onAnimationEnd={event => { if (event.animationName === "assistant-completion-check") setAnimate(false); }}>
    <svg viewBox="0 0 18 18" fill="none">
      <circle className="assistant-completion-icon__rim" cx="9" cy="9" r="6.75" strokeWidth="1.4" />
      {status === "running" ? <circle className="assistant-completion-icon__arc" cx="9" cy="9" r="6.75" strokeWidth="1.5" strokeLinecap="round" strokeDasharray="16 27" /> : null}
      {status === "completed" ? <path className="assistant-completion-icon__check" pathLength="1" d="m5.5 9 2.25 2.3 4.75-4.8" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /> : null}
      {status === "error" ? <path d="M9 5.5v4M9 12.2v.1" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /> : null}
      {status === "cancelled" ? <path d="M6 9h6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /> : null}
    </svg>
  </span>;
}
