"use client";

import { forwardRef, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { cva, type VariantProps } from "class-variance-authority";
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export const cn = (...v: ClassValue[]) => twMerge(clsx(v));

export const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl font-semibold transition-[transform,box-shadow,background-color,border-color] duration-200 ease-out-soft hover:-translate-y-px hover:shadow-[0_8px_16px_-10px_rgba(22,24,27,.45)] active:translate-y-0 active:scale-[.98] disabled:pointer-events-none disabled:opacity-50",
  {
    variants: {
      variant: {
        primary: "bg-gear text-ink border border-gear font-bold",
        dark: "bg-ink text-white border border-ink",
        outline: "bg-card text-ink border border-line",
        ghost: "bg-transparent text-ink border border-transparent hover:bg-soft hover:shadow-none",
        dashed: "bg-card text-ink border border-dashed border-[#a9aaa4]",
        danger: "bg-card text-bad border border-[#f1c5c0]",
        ondark: "bg-transparent text-white border border-[#4a4e54]",
      },
      size: {
        sm: "min-h-10 px-3 text-sm",
        md: "min-h-11 px-4 text-[15px]",
        lg: "min-h-[52px] px-6 text-base",
        icon: "size-11 p-0",
      },
    },
    defaultVariants: { variant: "outline", size: "md" },
  },
);

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  busy?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button({ className, variant, size, busy, children, disabled, ...props }, ref) {
  return (
    <button ref={ref} className={cn(buttonVariants({ variant, size }), className)} disabled={disabled || busy} aria-busy={busy || undefined} {...props}>
      {busy && <Spinner />}
      {children}
    </button>
  );
});

export const btn = buttonVariants;

export function Spinner({ className = "" }: { className?: string }) {
  return (
    <svg className={cn("size-4", className)} viewBox="0 0 24 24" style={{ animation: "gearo-spin .8s linear infinite" }} aria-hidden="true">
      <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeOpacity=".25" strokeWidth="3" />
      <path d="M21 12a9 9 0 0 0-9-9" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

const fieldCls =
  "w-full min-h-11 rounded-xl border border-[#d3d4ce] bg-card px-3 py-2.5 text-[15px] text-ink placeholder:text-[#8a8e94] transition-[border-color,box-shadow] focus:border-ink focus:outline-none focus:ring-[3px] focus:ring-gear/45 disabled:bg-soft";

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...p }, ref) {
  return <input ref={ref} className={cn(fieldCls, className)} {...p} />;
});

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea({ className, ...p }, ref) {
  return <textarea ref={ref} className={cn(fieldCls, "resize-y", className)} {...p} />;
});

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(function Select({ className, ...p }, ref) {
  return <select ref={ref} className={cn(fieldCls, "pr-8", className)} {...p} />;
});

export function Field({ label, htmlFor, hint, children, className }: { label: string; htmlFor?: string; hint?: string; children: ReactNode; className?: string }) {
  return (
    <div className={className}>
      <label htmlFor={htmlFor} className="mb-1.5 block text-[13px] font-semibold text-[#4a4e54]">
        {label}
      </label>
      {children}
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
    </div>
  );
}

export function Card({ className, children, delay = 0, as: Tag = "section", ...rest }: { className?: string; children: ReactNode; delay?: number; as?: "section" | "div" | "aside"; "aria-labelledby"?: string; "aria-label"?: string }) {
  return (
    <Tag className={cn("relative min-w-0 animate-rise rounded-[20px] border border-line bg-card p-5", className)} style={{ animationDelay: `${delay}ms` }} {...rest}>
      {children}
    </Tag>
  );
}

const tones = {
  grey: "bg-greybg text-[#4a4e54]",
  warn: "bg-warnbg text-warn",
  info: "bg-infobg text-info",
  ok: "bg-okbg text-ok",
  dark: "bg-ink text-white",
  bad: "bg-badbg text-bad",
  gear: "bg-gear text-ink",
} as const;

export function Chip({ tone = "grey", children, pulse, className }: { tone?: keyof typeof tones; children: ReactNode; pulse?: boolean; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-[13px] font-semibold", tones[tone], className)}>
      {pulse && <span className="size-[7px] animate-pulse-dot rounded-full bg-current" aria-hidden="true" />}
      {children}
    </span>
  );
}

export function Seg<T extends string>({ value, options, onChange, label, className }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string; className?: string }) {
  return (
    <div role="group" aria-label={label} className={cn("inline-flex gap-1 rounded-[14px] bg-[#e5e6e1] p-1", className)}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          className="min-h-10 flex-1 whitespace-nowrap rounded-[10px] px-3.5 font-semibold text-muted transition-[background-color,color,box-shadow] aria-pressed:bg-card aria-pressed:text-ink aria-pressed:shadow-[0_2px_8px_-3px_rgba(22,24,27,.35)]"
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Pills<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          className="min-h-11 rounded-full border border-line bg-card px-4 font-semibold transition-colors aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-white"
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Dialog({ open, onOpenChange, title, description, children, wide, locked, className }: { open: boolean; onOpenChange: (v: boolean) => void; title: string; description?: string; children: ReactNode; wide?: boolean | "xl"; locked?: boolean; className?: string }) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-ink/45 backdrop-blur-[2px] data-[state=open]:animate-[fadein_.2s_ease]" />
        <DialogPrimitive.Content
          onEscapeKeyDown={locked ? (e) => e.preventDefault() : undefined}
          onPointerDownOutside={locked ? (e) => e.preventDefault() : undefined}
          onInteractOutside={locked ? (e) => e.preventDefault() : undefined}
          className={cn(
            "fixed left-1/2 top-1/2 z-50 max-h-[90vh] w-[calc(100vw-24px)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-[22px] border border-line bg-card p-5 shadow-[0_30px_60px_-30px_rgba(22,24,27,.6)] focus:outline-none data-[state=open]:animate-[popin_.25s_cubic-bezier(.2,.8,.2,1)]",
            wide === "xl" ? "max-w-[920px]" : wide ? "max-w-[720px]" : "max-w-[480px]",
            className,
          )}
        >
          <div className="mb-4 flex items-start justify-between gap-3">
            <div>
              <DialogPrimitive.Title className="font-cond text-2xl font-bold leading-tight">{title}</DialogPrimitive.Title>
              {description ? (
                <DialogPrimitive.Description className="mt-1 text-sm text-muted">{description}</DialogPrimitive.Description>
              ) : (
                <DialogPrimitive.Description className="sr-only">{title}</DialogPrimitive.Description>
              )}
            </div>
            {!locked && (
              <DialogPrimitive.Close className="grid size-10 shrink-0 place-items-center rounded-xl text-muted hover:bg-soft hover:text-ink" aria-label="Tutup">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
                  <path d="M6 6l12 12M18 6L6 18" />
                </svg>
              </DialogPrimitive.Close>
            )}
          </div>
          {children}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 px-6 py-10 text-center">
      <p className="font-cond text-xl font-bold">{title}</p>
      {children && <p className="max-w-md text-sm text-muted">{children}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function ErrorNote({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="rounded-xl bg-badbg px-3.5 py-2.5 text-sm font-semibold text-bad">
      {children}
    </p>
  );
}
