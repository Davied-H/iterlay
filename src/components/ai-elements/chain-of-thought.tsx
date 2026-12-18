// Adapted from AI Elements chain-of-thought (https://elements.ai-sdk.dev).
"use client";

import { useControllableState } from "@radix-ui/react-use-controllable-state";
import { Badge } from "@/components/ui/badge";
import "./chain-of-thought.css";
import { cn } from "@/lib/utils";
import type { LucideIcon } from "lucide-react";
import { BrainIcon, ChevronDownIcon, DotIcon } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { createContext, memo, useContext, useId, useLayoutEffect, useMemo, useRef } from "react";

interface ChainOfThoughtContextValue {
  isOpen: boolean;
  triggerId: string;
  contentId: string;
  setIsOpen: (open: boolean) => void;
}

const ChainOfThoughtContext = createContext<ChainOfThoughtContextValue | null>(
  null
);

const useChainOfThought = () => {
  const context = useContext(ChainOfThoughtContext);
  if (!context) {
    throw new Error(
      "ChainOfThought components must be used within ChainOfThought"
    );
  }
  return context;
};

export type ChainOfThoughtProps = ComponentProps<"div"> & {
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
};

export const ChainOfThought = memo(
  ({
    className,
    open,
    defaultOpen = false,
    onOpenChange,
    children,
    ...props
  }: ChainOfThoughtProps) => {
    const [isOpen, setIsOpen] = useControllableState({
      defaultProp: defaultOpen,
      onChange: onOpenChange,
      prop: open,
    });

    const id = useId();
    const triggerId = `thought-trigger-${id}`;
    const contentId = `thought-content-${id}`;
    const chainOfThoughtContext = useMemo(
      () => ({ isOpen, setIsOpen, triggerId, contentId }),
      [isOpen, setIsOpen, triggerId, contentId]
    );

    return (
      <ChainOfThoughtContext.Provider value={chainOfThoughtContext}>
        <div className={cn("not-prose w-full", className)} {...props}>
          {children}
        </div>
      </ChainOfThoughtContext.Provider>
    );
  }
);

export type ChainOfThoughtHeaderProps = ComponentProps<"button"> & { icon?: LucideIcon; leading?: ReactNode };

export const ChainOfThoughtHeader = memo(
  ({ className, children, leading, icon: Icon = BrainIcon, onClick, ...props }: ChainOfThoughtHeaderProps) => {
    const { isOpen, setIsOpen, triggerId, contentId } = useChainOfThought();
    return <button {...props} type="button" id={triggerId} aria-expanded={isOpen} aria-controls={contentId}
      data-state={isOpen ? "open" : "closed"}
      className={cn("flex w-full items-center gap-2 text-muted-foreground text-sm transition-colors hover:text-foreground", className)}
      onClick={event => { onClick?.(event); if (!event.defaultPrevented) setIsOpen(!isOpen); }}>
      {leading !== undefined ? leading : <Icon className="size-4" aria-hidden="true" />}
      <span className="flex-1 text-left">{children ?? "Chain of Thought"}</span>
      <ChevronDownIcon className="chain-of-thought-chevron size-4" aria-hidden="true" />
    </button>;
  }
);

export type ChainOfThoughtStepProps = ComponentProps<"div"> & {
  icon?: LucideIcon;
  leading?: ReactNode;
  label: ReactNode;
  description?: ReactNode;
  status?: "complete" | "active" | "pending";
};

const stepStatusStyles = {
  active: "text-foreground",
  complete: "text-muted-foreground",
  pending: "text-muted-foreground/50",
};

export const ChainOfThoughtStep = memo(
  ({
    className,
    icon: Icon = DotIcon,
    leading,
    label,
    description,
    status = "complete",
    children,
    ...props
  }: ChainOfThoughtStepProps) => (
    <div
      data-step-status={status}
      className={cn(
        "flex gap-2 text-sm",
        stepStatusStyles[status],
        className
      )}
      {...props}
    >
      <div className="relative mt-0.5">
        {leading !== undefined ? leading : <Icon className="size-4" aria-hidden="true" />}
        <div className="absolute top-7 bottom-0 left-1/2 -mx-px w-px bg-border" />
      </div>
      <div className="flex-1 space-y-2 overflow-hidden">
        <div>{label}</div>
        {description && (
          <div className="text-muted-foreground text-xs">{description}</div>
        )}
        {children}
      </div>
    </div>
  )
);

export type ChainOfThoughtSearchResultsProps = ComponentProps<"div">;

export const ChainOfThoughtSearchResults = memo(
  ({ className, ...props }: ChainOfThoughtSearchResultsProps) => (
    <div
      className={cn("flex flex-wrap items-center gap-2", className)}
      {...props}
    />
  )
);

export type ChainOfThoughtSearchResultProps = ComponentProps<typeof Badge>;

export const ChainOfThoughtSearchResult = memo(
  ({ className, children, ...props }: ChainOfThoughtSearchResultProps) => (
    <Badge
      className={cn("gap-1 px-2 py-0.5 font-normal text-xs", className)}
      variant="secondary"
      {...props}
    >
      {children}
    </Badge>
  )
);

export type ChainOfThoughtContentProps = ComponentProps<"div">;

/** 只在首次打开时创建内容；后续折叠保留工具的 DOM 与展开状态。 */
export const ChainOfThoughtContent = memo(
  ({ className, children, ...props }: ChainOfThoughtContentProps) => {
    const { isOpen, triggerId, contentId } = useChainOfThought();
    const hasOpened = useRef(false);
    useLayoutEffect(() => { if (isOpen) hasOpened.current = true; }, [isOpen]);
    return <div id={contentId} role="region" aria-labelledby={triggerId} aria-hidden={!isOpen} inert={!isOpen}
      className="chain-of-thought-reveal" data-chain-reveal="" data-open={isOpen}>
      <div className="chain-of-thought-reveal__inner">
        {isOpen || hasOpened.current ? <div className="chain-of-thought-reveal__spacing">
          <div {...props} className={cn("chain-of-thought-body text-popover-foreground outline-none", className)}>{children}</div>
        </div> : null}
      </div>
    </div>;
  }
);

export type ChainOfThoughtImageProps = ComponentProps<"div"> & {
  caption?: string;
};

export const ChainOfThoughtImage = memo(
  ({ className, children, caption, ...props }: ChainOfThoughtImageProps) => (
    <div className={cn("mt-2 space-y-2", className)} {...props}>
      <div className="relative flex max-h-[22rem] items-center justify-center overflow-hidden rounded-lg bg-muted p-3">
        {children}
      </div>
      {caption && <p className="text-muted-foreground text-xs">{caption}</p>}
    </div>
  )
);

ChainOfThought.displayName = "ChainOfThought";
ChainOfThoughtHeader.displayName = "ChainOfThoughtHeader";
ChainOfThoughtStep.displayName = "ChainOfThoughtStep";
ChainOfThoughtSearchResults.displayName = "ChainOfThoughtSearchResults";
ChainOfThoughtSearchResult.displayName = "ChainOfThoughtSearchResult";
ChainOfThoughtContent.displayName = "ChainOfThoughtContent";
ChainOfThoughtImage.displayName = "ChainOfThoughtImage";
