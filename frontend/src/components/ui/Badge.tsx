import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { Slot } from "radix-ui"

import { cn } from "@/lib/utils"

const badgeVariants = cva(
  "group/badge inline-flex h-5 w-fit shrink-0 items-center justify-center gap-1 overflow-hidden rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap transition-all focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 [&>svg]:pointer-events-none [&>svg]:size-3!",
  {
    variants: {
      variant: {
        default: "bg-[var(--surface-400)] text-[var(--primary)] border-[var(--border)]",
        secondary:
          "bg-[var(--surface-500)] text-[rgba(38,37,30,0.6)] border-[var(--border)] dark:text-[rgba(242,241,237,0.6)]",
        destructive:
          "bg-[#cf2d56]/10 text-[#cf2d56] border-[rgba(207,45,86,0.2)] focus-visible:ring-[#cf2d56]/20",
        outline:
          "border-[var(--border-medium)] text-[rgba(38,37,30,0.6)] bg-transparent dark:text-[rgba(242,241,237,0.6)]",
        ghost:
          "bg-[rgba(38,37,30,0.06)] text-[rgba(38,37,30,0.55)] border-transparent hover:bg-[rgba(38,37,30,0.1)] dark:bg-[rgba(242,241,237,0.06)] dark:text-[rgba(242,241,237,0.55)] dark:hover:bg-[rgba(242,241,237,0.1)]",
        link: "text-[#f54e00] underline-offset-4 hover:underline border-transparent",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

function Badge({
  className,
  variant = "default",
  asChild = false,
  ...props
}: React.ComponentProps<"span"> &
  VariantProps<typeof badgeVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : "span"

  return (
    <Comp
      data-slot="badge"
      data-variant={variant}
      className={cn(badgeVariants({ variant }), className)}
      {...props}
    />
  )
}

interface ColorBadgeProps {
  label: string
  color?: string
  className?: string
}

function ColorBadge({ label, color, className }: ColorBadgeProps) {
  if (color) {
    return (
      <span
        className={cn(
          "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium",
          className
        )}
        style={{
          backgroundColor: color + "20",
          color,
        }}
      >
        {label}
      </span>
    )
  }
  return <Badge className={className}>{label}</Badge>
}

export { Badge, badgeVariants }
export default ColorBadge