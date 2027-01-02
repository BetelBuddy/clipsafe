import * as React from "react";
import { ProgressBar as AstryxProgressBar } from "@astryxdesign/core/ProgressBar";

import { cn } from "@/lib/utils";

export interface ProgressProps extends React.HTMLAttributes<HTMLDivElement> {
  value?: number | null;
  max?: number;
}

const Progress = React.forwardRef<HTMLDivElement, ProgressProps>(
  ({ className, value, max = 100, "aria-label": ariaLabel, ...props }, ref) => (
    <AstryxProgressBar
      ref={ref}
      value={value ?? 0}
      max={max}
      label={ariaLabel ?? "Progress"}
      isLabelHidden
      className={cn("w-full", className)}
      {...(props as Record<string, unknown>)}
    />
  ),
);
Progress.displayName = "Progress";

export { Progress };
