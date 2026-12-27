"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { type FormEvent, Fragment, useRef, useState } from "react";
import { Button } from "@/components/motion/button";
import {
  AnimatedSelect,
  AnimatedSelectContent,
  AnimatedSelectGroup,
  AnimatedSelectItem,
  AnimatedSelectTrigger,
  AnimatedSelectValue,
} from "@/components/premium/animated-select";
import { EASE_OUT } from "@/lib/ease";
import { cn } from "@/lib/utils";

export const settingsInput =
  "mt-2 h-10 w-full rounded-full border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50";

export type SettingsSaveStatus = "idle" | "saving" | "saved" | "error";

export function useSettingsForm<T>(
  initial: T,
  onSave?: (value: T) => void | Promise<void>,
) {
  const [value, setValue] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [status, setStatus] = useState<SettingsSaveStatus>("idle");
  const lock = useRef(false);
  const dirty = JSON.stringify(value) !== JSON.stringify(saved);

  function update(next: T) {
    setValue(next);
    setStatus("idle");
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (lock.current || !dirty) return;
    lock.current = true;
    setStatus("saving");
    try {
      await onSave?.(value);
      setSaved(value);
      setStatus("saved");
    } catch {
      setStatus("error");
    } finally {
      lock.current = false;
    }
  }

  return {
    value,
    update,
    status,
    dirty,
    submit,
    reset: () => {
      setValue(saved);
      setStatus("idle");
    },
  };
}

export interface SettingsFooterLabels {
  error: string;
  saving: string;
  saved: string;
  unsaved: string;
  upToDate: string;
  discard: string;
  saveChanges: string;
  savingButton: string;
}

const DEFAULT_FOOTER_LABELS: SettingsFooterLabels = {
  error: "Couldn’t save your changes. Please try again.",
  saving: "Saving changes…",
  saved: "Your changes are saved.",
  unsaved: "You have unsaved changes.",
  upToDate: "You’re all up to date.",
  discard: "Discard",
  saveChanges: "Save changes",
  savingButton: "Saving…",
};

export function SettingsFooter({
  dirty,
  status,
  errorMessage,
  reset,
  labels,
  className,
}: {
  dirty: boolean;
  status: SettingsSaveStatus;
  errorMessage?: string;
  reset: () => void;
  labels?: Partial<SettingsFooterLabels>;
  className?: string;
}) {
  const reduce = useReducedMotion();
  const copy = { ...DEFAULT_FOOTER_LABELS, ...labels };
  const message =
    status === "error"
      ? errorMessage || copy.error
      : status === "saving"
        ? copy.saving
        : status === "saved" && !dirty
          ? copy.saved
          : dirty
            ? copy.unsaved
            : copy.upToDate;

  return (
    <footer
      className={cn(
        "flex flex-wrap items-center justify-between gap-4 border-t border-border bg-background/95 px-5 py-4 backdrop-blur-sm sm:px-8 lg:px-12",
        className,
      )}
    >
      <output
        aria-live="polite"
        className={cn(
          "min-w-0 text-sm",
          status === "error" ? "text-destructive" : "text-muted-foreground",
        )}
      >
        <AnimatePresence mode="wait" initial={false}>
          <motion.span
            key={message}
            className="block truncate"
            initial={{ opacity: 0, y: reduce ? 0 : 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: reduce ? 0 : -4 }}
            transition={{ duration: reduce ? 0 : 0.15, ease: EASE_OUT }}
          >
            {message}
          </motion.span>
        </AnimatePresence>
      </output>
      <div className="flex shrink-0 gap-2">
        <Button
          type="button"
          variant="ghost"
          onClick={reset}
          disabled={!dirty || status === "saving"}
          className="h-9 rounded-full focus-visible:ring-2 focus-visible:ring-ring"
        >
          {copy.discard}
        </Button>
        <Button
          type="submit"
          disabled={!dirty || status === "saving"}
          className="h-9 rounded-full focus-visible:ring-2 focus-visible:ring-ring"
        >
          {status === "saving" ? copy.savingButton : copy.saveChanges}
        </Button>
      </div>
    </footer>
  );
}

export type SettingsSelectOption = {
  id: string;
  label: string;
  description?: string;
  disabled?: boolean;
  group?: string;
};

export type SettingsSelectProps = {
  options: readonly SettingsSelectOption[];
  value?: string;
  onValueChange?: (value: string) => void;
  /** Accessible name; the visible label sits above the field. */
  label?: string;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
};

/** A full-width Animated Select sized for settings forms, with optional grouping. */
export function SettingsSelect({
  options,
  value,
  onValueChange,
  label,
  placeholder,
  disabled,
  className,
}: SettingsSelectProps) {
  const hasGroups = options.some((option) => Boolean(option.group));

  const grouped = hasGroups
    ? options.reduce<Array<{ group?: string; items: SettingsSelectOption[] }>>(
        (acc, option) => {
          const last = acc[acc.length - 1];
          if (last && last.group === option.group) {
            last.items.push(option);
          } else {
            acc.push({ group: option.group, items: [option] });
          }
          return acc;
        },
        [],
      )
    : null;

  return (
    <AnimatedSelect
      value={value}
      onValueChange={onValueChange}
      disabled={disabled}
    >
      <AnimatedSelectTrigger
        aria-label={label}
        className={cn("w-full min-w-0", className)}
      >
        <AnimatedSelectValue placeholder={placeholder} />
      </AnimatedSelectTrigger>
      <AnimatedSelectContent minWidth={180}>
        {grouped
          ? grouped.map((bucket, bucketIndex) =>
              bucket.group ? (
                <AnimatedSelectGroup
                  key={`${bucket.group}-${bucketIndex}`}
                  label={bucket.group}
                >
                  {bucket.items.map((option) => (
                    <AnimatedSelectItem
                      key={option.id}
                      value={option.id}
                      description={option.description}
                      disabled={option.disabled}
                    >
                      {option.label}
                    </AnimatedSelectItem>
                  ))}
                </AnimatedSelectGroup>
              ) : (
                <Fragment key={`ungrouped-${bucketIndex}`}>
                  {bucket.items.map((option) => (
                    <AnimatedSelectItem
                      key={option.id}
                      value={option.id}
                      description={option.description}
                      disabled={option.disabled}
                    >
                      {option.label}
                    </AnimatedSelectItem>
                  ))}
                </Fragment>
              ),
            )
          : options.map((option) => (
              <AnimatedSelectItem
                key={option.id}
                value={option.id}
                description={option.description}
                disabled={option.disabled}
              >
                {option.label}
              </AnimatedSelectItem>
            ))}
      </AnimatedSelectContent>
    </AnimatedSelect>
  );
}
