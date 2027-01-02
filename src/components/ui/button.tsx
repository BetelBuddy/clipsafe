import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import {
  Button as AstryxButton,
  type ButtonSize as AstryxButtonSize,
  type ButtonVariant as AstryxButtonVariant,
} from "@astryxdesign/core/Button";

import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg text-sm font-medium ring-offset-background transition-[color,background-color,border-color,box-shadow,transform] duration-150 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground shadow-subtle hover:bg-primary/90",
        destructive: "bg-destructive text-destructive-foreground shadow-subtle hover:bg-destructive/90",
        outline: "border border-control-border bg-background text-foreground shadow-subtle hover:bg-surface-elevated",
        secondary: "bg-secondary text-secondary-foreground hover:bg-surface-hover",
        ghost: "text-foreground hover:bg-surface-elevated",
        link: "text-primary underline-offset-4 hover:underline active:scale-100",
      },
      size: {
        default: "h-10 px-4 py-2",
        sm: "h-8 rounded-lg px-3 text-xs",
        lg: "h-11 rounded-xl px-6 text-sm font-medium",
        icon: "h-9 w-9 rounded-lg",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

const ASTRYX_VARIANT_MAP: Record<
  NonNullable<VariantProps<typeof buttonVariants>["variant"]>,
  AstryxButtonVariant
> = {
  default: "primary",
  destructive: "destructive",
  outline: "secondary",
  secondary: "secondary",
  ghost: "ghost",
  link: "ghost",
};

const ASTRYX_SIZE_MAP: Record<
  NonNullable<VariantProps<typeof buttonVariants>["size"]>,
  AstryxButtonSize
> = {
  default: "md",
  sm: "sm",
  lg: "lg",
  icon: "sm",
};

function extractPlainText(node: React.ReactNode): string {
  if (typeof node === "string" || typeof node === "number") {
    return String(node);
  }
  if (Array.isArray(node)) {
    return node.map(extractPlainText).join("");
  }
  if (React.isValidElement(node)) {
    const props = node.props as { children?: React.ReactNode; "aria-hidden"?: boolean | "true" | "false" };
    if (props["aria-hidden"] === true || props["aria-hidden"] === "true") {
      return "";
    }
    return extractPlainText(props.children);
  }
  return "";
}

type BaseButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> &
  Omit<VariantProps<typeof buttonVariants>, "size"> & {
    asChild?: boolean;
  };

export type AccessibleLabelProps =
  | { "aria-label": string; "aria-labelledby"?: string }
  | { "aria-labelledby": string; "aria-label"?: string };

export type ButtonProps =
  | (BaseButtonProps & {
      size?: Exclude<VariantProps<typeof buttonVariants>["size"], "icon">;
    })
  | (Omit<BaseButtonProps, "aria-label" | "aria-labelledby"> &
      AccessibleLabelProps & {
        size: "icon";
      });

export type IconButtonProps = Omit<BaseButtonProps, "aria-label" | "aria-labelledby"> &
  AccessibleLabelProps;

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    // Astryx Button always mounts an empty VisuallyHidden <span role="status"> for async loading.
    // Strip the redundant empty role="status" on mount so page-level live status regions remain unique.
    const combinedRef = React.useCallback(
      (node: HTMLButtonElement | null) => {
        if (node && !asChild) {
          const liveRegion = node.lastElementChild;
          if (liveRegion?.getAttribute("role") === "status" && liveRegion.textContent === "") {
            liveRegion.removeAttribute("role");
          }
        }
        if (typeof ref === "function") {
          ref(node);
        } else if (ref && typeof ref === "object") {
          (ref as React.MutableRefObject<HTMLButtonElement | null>).current = node;
        }
      },
      [asChild, ref],
    );

    if (asChild) {
      return <Slot className={cn(buttonVariants({ variant, size, className }))} ref={ref} {...props} />;
    }

    const {
      disabled,
      children,
      type = "button",
      name,
      value,
      form,
      onClick,
      title,
      "aria-label": ariaLabel,
      "aria-labelledby": ariaLabelledBy,
      ...rest
    } = props;

    const resolvedVariant = ASTRYX_VARIANT_MAP[variant ?? "default"];
    const resolvedSize = ASTRYX_SIZE_MAP[size ?? "default"];
    const isIconOnly = size === "icon";
    const plainText = extractPlainText(children).replace(/\s+/g, " ").trim();
    const astryxLabel = ariaLabel ?? plainText;

    // Forward native HTML button attributes that Astryx BaseProps omits (e.g., disabled, title)
    const nativeCompatProps: Record<string, unknown> = {
      ...(rest as Record<string, unknown>),
      ...(disabled ? { disabled: true } : {}),
      ...(title !== undefined ? { title } : {}),
    };

    return (
      <AstryxButton
        ref={combinedRef}
        label={astryxLabel}
        variant={resolvedVariant}
        size={resolvedSize}
        type={type}
        name={name}
        value={value}
        form={form}
        isDisabled={Boolean(disabled)}
        isIconOnly={isIconOnly}
        icon={isIconOnly ? children : undefined}
        onClick={onClick}
        aria-labelledby={ariaLabelledBy}
        className={cn(buttonVariants({ variant, size, className }))}
        {...nativeCompatProps}
      >
        {isIconOnly ? undefined : typeof children === "string" && !ariaLabel ? undefined : children}
      </AstryxButton>
    );
  },
);
Button.displayName = "Button";

const IconButton = React.forwardRef<HTMLButtonElement, IconButtonProps>(
  ({ className, variant, asChild = false, ...props }, ref) => {
    return (
      <Button
        ref={ref}
        variant={variant}
        size="icon"
        asChild={asChild}
        className={className}
        {...props}
      />
    );
  },
);
IconButton.displayName = "IconButton";

// eslint-disable-next-line react-refresh/only-export-components
export { Button, IconButton, buttonVariants };
