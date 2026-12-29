import { GripVertical } from "lucide-react";
import {
  Group,
  Panel,
  Separator,
  type GroupImperativeHandle,
  type GroupProps,
  type PanelImperativeHandle,
  type PanelProps,
  type SeparatorProps,
} from "react-resizable-panels";

import { cn } from "@/lib/utils";

type ResizablePanelGroupProps = GroupProps & {
  /** Backwards-compatible alias for react-resizable-panels v4 `orientation`. */
  direction?: "horizontal" | "vertical";
};

const ResizablePanelGroup = ({
  className,
  direction,
  orientation,
  ...props
}: ResizablePanelGroupProps) => {
  const resolvedOrientation = orientation ?? direction ?? "horizontal";
  return (
    <Group
      orientation={resolvedOrientation}
      className={cn(
        "flex h-full w-full",
        resolvedOrientation === "vertical" && "flex-col",
        className,
      )}
      {...props}
    />
  );
};

const ResizablePanel = ({ ...props }: PanelProps) => <Panel {...props} />;

type ResizableHandleProps = SeparatorProps & {
  withHandle?: boolean;
  /** Orientation of the parent group: "horizontal" renders a vertical divider, "vertical" renders a horizontal divider. */
  orientation?: "horizontal" | "vertical";
};

const ResizableHandle = ({
  withHandle,
  orientation = "horizontal",
  className,
  "aria-label": ariaLabel = "Resize panel",
  ...props
}: ResizableHandleProps) => {
  const isVerticalGroup = orientation === "vertical";
  return (
    <Separator
      aria-label={ariaLabel}
      className={cn(
        "relative flex items-center justify-center bg-border transition-colors hover:bg-primary/60 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary data-[separator=hover]:bg-primary/60 data-[separator=active]:bg-primary",
        isVerticalGroup
          ? "h-1 w-full cursor-row-resize"
          : "w-1 h-full cursor-col-resize",
        className,
      )}
      {...props}
    >
      {withHandle && (
        <div
          aria-hidden="true"
          className={cn(
            "z-10 flex h-4 w-3 items-center justify-center rounded-sm border border-border bg-card/90 text-muted-foreground",
            isVerticalGroup && "rotate-90",
          )}
        >
          <GripVertical className="h-2.5 w-2.5" />
        </div>
      )}
    </Separator>
  );
};

export {
  ResizablePanelGroup,
  ResizablePanel,
  ResizableHandle,
  type GroupImperativeHandle,
  type PanelImperativeHandle,
};
