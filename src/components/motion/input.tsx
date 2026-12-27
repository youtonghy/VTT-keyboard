"use client";

import {
  forwardRef,
  type InputHTMLAttributes,
  type ReactNode,
  useId,
} from "react";
import { cn } from "@/lib/utils";

export interface InputClassNames {
  root?: string;
  label?: string;
  field?: string;
  input?: string;
}

export interface InputProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, "onChange"> {
  label?: string;
  error?: string | boolean;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
  onChange?: (value: string) => void;
  classNames?: InputClassNames;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  {
    id: providedId,
    label,
    error,
    leftIcon,
    rightIcon,
    disabled,
    onChange,
    className,
    classNames,
    ...rest
  },
  ref,
) {
  const generatedId = useId();
  const id = providedId ?? generatedId;
  const hasError = Boolean(error);

  return (
    <div className={cn("min-w-0", className, classNames?.root)}>
      {label ? (
        <label
          htmlFor={id}
          className={cn(
            "mb-2 block text-sm font-medium text-foreground",
            classNames?.label,
          )}
        >
          {label}
        </label>
      ) : null}
      <div
        className={cn(
          "relative flex h-10 w-full items-center rounded-full border border-border bg-background transition-colors",
          "hover:border-border-strong focus-within:ring-2 focus-within:ring-ring",
          hasError && "border-destructive focus-within:ring-destructive/40",
          disabled && "cursor-not-allowed opacity-50",
          classNames?.field,
        )}
      >
        {leftIcon ? (
          <span
            aria-hidden="true"
            className="pointer-events-none flex shrink-0 items-center pl-3 text-muted-foreground"
          >
            {leftIcon}
          </span>
        ) : null}
        <input
          ref={ref}
          id={id}
          disabled={disabled}
          aria-invalid={hasError || undefined}
          onChange={(event) => onChange?.(event.target.value)}
          className={cn(
            "h-full w-full min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed",
            leftIcon ? "pl-2" : "pl-3.5",
            rightIcon ? "pr-1.5" : "pr-3.5",
            classNames?.input,
          )}
          {...rest}
        />
        {rightIcon ? (
          <span className="flex shrink-0 items-center pr-1">{rightIcon}</span>
        ) : null}
      </div>
      {typeof error === "string" && error ? (
        <p role="alert" className="mt-1.5 px-1 text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
});
