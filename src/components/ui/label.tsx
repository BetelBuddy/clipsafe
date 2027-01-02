import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { Text as AstryxText } from "@astryxdesign/core/Text";

import { cn } from "@/lib/utils";

const labelVariants = cva("text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70");

export type LabelProps = React.LabelHTMLAttributes<HTMLLabelElement> & VariantProps<typeof labelVariants>;

const Label = React.forwardRef<HTMLLabelElement, LabelProps>(({ className, children, ...props }, ref) => (
  <AstryxText
    as="label"
    type="label"
    weight="medium"
    ref={ref as React.Ref<HTMLElement>}
    className={cn(labelVariants(), className)}
    {...(props as Record<string, unknown>)}
  >
    {children}
  </AstryxText>
));
Label.displayName = "Label";

export { Label };
