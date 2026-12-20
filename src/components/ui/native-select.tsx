import * as React from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import "./native-select.css";

interface NativeSelectProps extends Omit<React.SelectHTMLAttributes<HTMLSelectElement>, "multiple" | "size"> {
  containerClassName?: string;
}

/** 保留原生选择与键盘操作，箭头和文字留白由统一样式控制。 */
export const NativeSelect = React.forwardRef<HTMLSelectElement, NativeSelectProps>(
  ({ className, containerClassName, children, ...props }, ref) => (
    <span className={cn("native-select", containerClassName)} data-native-select>
      <select
        {...props}
        ref={ref}
        className={cn("native-select-control h-[30px] rounded-md border border-input bg-background py-1 text-xs transition-colors disabled:cursor-not-allowed disabled:opacity-50", className)}
      >
        {children}
      </select>
      <ChevronDown className="native-select-indicator" data-native-select-indicator aria-hidden="true" />
    </span>
  )
);
NativeSelect.displayName = "NativeSelect";
