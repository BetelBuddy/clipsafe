import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { Badge as AstryxBadge, type BadgeVariant as AstryxBadgeVariant } from "@astryxdesign/core/Badge";

import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2",
  {
    variants: {
      variant: {
        default: "border-transparent bg-primary text-primary-foreground",
        secondary: "border-border/60 bg-secondary text-secondary-foreground",
        destructive: "border-transparent bg-destructive text-destructive-foreground",
        outline: "border-border text-foreground",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

const ASTRYX_BADGE_VARIANT_MAP: Record<
  NonNullable<VariantProps<typeof badgeVariants>["variant"]>,
  AstryxBadgeVariant
> = {
  default: "info",
  secondary: "neutral",
  destructive: "error",
  outline: "neutral",
};

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement>, VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, children, ...props }: BadgeProps) {
  const astryxVariant = ASTRYX_BADGE_VARIANT_MAP[variant ?? "default"];
  return (
    <AstryxBadge
      variant={astryxVariant}
      label={children}
      className={cn(badgeVariants({ variant }), className)}
      {...(props as Record<string, unknown>)}
    />
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export { Badge, badgeVariants };
