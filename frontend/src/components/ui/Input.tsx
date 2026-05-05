import * as React from "react"

import { cn } from "@/lib/utils"

const Input = React.forwardRef<HTMLInputElement, React.ComponentProps<"input">>(
  ({ className, type, ...props }, ref) => {
    return (
      <input
        type={type}
        data-slot="input"
        ref={ref}
        className={cn(
          "h-8 min-w-0 rounded-md border bg-transparent px-3 py-1.5 text-base transition-colors outline-none file:inline-flex file:h-6 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-[var(--muted-foreground)] focus-visible:border-[var(--accent)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/30 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-[var(--destructive)] aria-invalid:ring-2 aria-invalid:ring-[var(--destructive)]/20",
          "border-[var(--border)]",
          className
        )}
        {...props}
      />
    )
  }
)
Input.displayName = "Input"

interface InputFieldProps extends React.ComponentProps<"input"> {
  label?: string
  labelClassName?: string
  error?: string
}

function InputField({ label, labelClassName, error, className, ...props }: InputFieldProps) {
  return (
    <div className="flex flex-col gap-1.5">
      {label && (
        <label className={cn("text-[var(--title-sm)] font-medium leading-[1.4] text-[var(--ink)]", labelClassName)}>{label}</label>
      )}
      <Input
        className={cn(error && "border-[var(--destructive)]", className)}
        aria-invalid={!!error}
        {...props}
      />
      {error && <p className="text-xs text-[var(--destructive)]">{error}</p>}
    </div>
  )
}

export { Input }
export default InputField