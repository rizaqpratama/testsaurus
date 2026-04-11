import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { Slot } from "radix-ui"

import { cn } from "@/lib/utils"

const buttonVariants = cva(
  "group/button inline-flex shrink-0 items-center justify-center border border-transparent bg-clip-padding text-sm font-medium whitespace-nowrap transition-all outline-none select-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 active:translate-y-px disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "bg-[var(--surface-300)] text-[var(--primary)] hover:text-[var(--destructive)] border-[var(--border-primary)] dark:bg-[var(--surface-300)] dark:text-[var(--primary-foreground)] dark:hover:text-[var(--destructive)]",
        cta: "bg-[var(--accent)] text-[var(--accent-foreground)] hover:bg-[var(--accent)]/90 hover:text-[var(--foreground)] border-[var(--border)] dark:bg-[var(--accent)] dark:text-[var(--accent-foreground)]",
        outline:
          "border-[var(--border-primary)] bg-transparent hover:bg-[var(--surface-300)] hover:text-[var(--destructive)] dark:border-[var(--border)] dark:hover:bg-[var(--surface-300)] dark:hover:text-[var(--destructive)]",
        secondary:
          "bg-[var(--surface-400)] text-[rgba(38,37,30,0.6)] hover:text-[var(--destructive)] rounded-full dark:text-[rgba(242,241,237,0.6)] dark:hover:text-[var(--destructive)]",
        subtle:
          "bg-transparent text-[rgba(38,37,30,0.55)] hover:bg-[rgba(38,37,30,0.06)] hover:text-[var(--primary)] dark:text-[rgba(242,241,237,0.55)] dark:hover:bg-[rgba(242,241,237,0.06)] dark:hover:text-[var(--primary-foreground)]",
        ghost:
          "bg-[rgba(38,37,30,0.06)] text-[rgba(38,37,30,0.55)] hover:text-[var(--primary)] hover:bg-[rgba(38,37,30,0.1)] dark:bg-[rgba(242,241,237,0.06)] dark:text-[rgba(242,241,237,0.55)] dark:hover:text-[var(--primary-foreground)] dark:hover:bg-[rgba(242,241,237,0.1)]",
        destructive:
          "bg-[var(--destructive)]/10 text-[var(--destructive)] hover:bg-[var(--destructive)]/20 focus-visible:border-[var(--destructive)]/40 focus-visible:ring-[var(--destructive)]/20",
        link: "text-[var(--accent)] underline-offset-4 hover:underline",
      },
      size: {
        default:
          "h-8 gap-1.5 px-3 py-2 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2 rounded-md",
        xs: "h-6 gap-1 rounded px-2 text-xs in-data-[slot=button-group]:rounded has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3",
        sm: "h-7 gap-1 rounded px-2.5 text-[0.8rem] in-data-[slot=button-group]:rounded has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3.5",
        lg: "h-9 gap-1.5 px-4 py-2.5 has-data-[icon=inline-end]:pr-3 has-data-[icon=inline-start]:pl-3 rounded-md",
        icon: "size-8 rounded-md",
        "icon-xs":
          "size-6 rounded in-data-[slot=button-group]:rounded [&_svg:not([class*='size-'])]:size-3",
        "icon-sm":
          "size-7 rounded",
        "icon-lg": "size-9 rounded-md",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  asChild = false,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean
  }) {
  const Comp = asChild ? Slot.Root : "button"

  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
export default Button