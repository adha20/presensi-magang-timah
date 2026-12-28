import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-[8px] text-[14px] font-semibold tracking-[-0.1px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-teal/40 disabled:pointer-events-none disabled:opacity-50 cursor-pointer",
  {
    variants: {
      variant: {
        default: "bg-brand-navy text-white hover:bg-[#131d47]",
        outline:
          "border border-border-control bg-white text-brand-navy hover:bg-surface-subtle",
        secondary: "bg-highlight text-brand-navy hover:bg-[#e1ecfd]",
        ghost: "text-text-secondary hover:bg-surface-subtle hover:text-brand-navy",
        destructiveOutline:
          "border border-[#e6b8b8] bg-white text-[#c93b2f] hover:bg-status-danger-bg",
        destructive: "bg-[#c93b2f] text-white hover:bg-[#b23025]",
        link: "text-brand-teal hover:underline p-0 h-auto font-semibold",
      },
      size: {
        default: "h-[40px] px-4",
        sm: "h-[34px] px-3 text-[13px]",
        lg: "h-[48px] px-6 text-[15px]",
        icon: "h-[36px] w-[36px] rounded-[7px]",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        {...props}
      />
    );
  }
);
Button.displayName = "Button";

export { Button, buttonVariants };

