"use client";

import { Check } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  type ComponentType,
  isValidElement,
  type ReactNode,
  useCallback,
  useContext,
  useId,
  useLayoutEffect,
  useMemo,
  useState,
} from "react";
import { SPRING_SWAP } from "@/lib/ease";
import { cn } from "@/lib/utils";
import {
  CollectingContext,
  GroupContext,
  HighlightContext,
  useAnimatedSelect,
} from "./animated-select-context";
import { highlightTransition } from "./animated-select-motion";

/** Plain text inside a node, for search and typeahead. */
function textOf(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return `${node}`;
  if (Array.isArray(node)) return node.map(textOf).join("");
  if (isValidElement<{ children?: ReactNode }>(node)) {
    return textOf(node.props.children);
  }
  return "";
}

export type AnimatedSelectItemProps = {
  value: string;
  children: ReactNode;
  /** Text for search and typeahead when the children aren't plain text. */
  textValue?: string;
  /** A second line under the label, in the menu only. */
  description?: ReactNode;
  icon?: ComponentType<{ className?: string }>;
  disabled?: boolean;
  className?: string;
};

/** One option. The trigger shows its icon and label once it's chosen. */
export function AnimatedSelectItem({
  value,
  children,
  textValue,
  description,
  icon: Icon,
  disabled = false,
  className,
}: AnimatedSelectItemProps) {
  const select = useAnimatedSelect("AnimatedSelectItem");
  const collecting = useContext(CollectingContext);
  const group = useContext(GroupContext);
  const highlightId = useContext(HighlightContext);
  const reduce = useReducedMotion();
  const text = textValue ?? textOf(children);
  const visible = select.matches(text);
  const active = select.activeValue === value;
  const selected = select.value === value;
  const { register, retain, unregister } = select;

  useLayoutEffect(() => {
    retain(value);
    return () => unregister(value);
  }, [retain, unregister, value]);
  useLayoutEffect(() => {
    register(value, { textValue: text, label: children, icon: Icon, disabled });
  });
  useLayoutEffect(() => {
    group?.report(value, visible);
  }, [group, value, visible]);
  useLayoutEffect(() => () => group?.report(value, false), [group, value]);

  if (collecting || !visible) return null;

  return (
    // Focus stays on the list or search field, which point here with
    // aria-activedescendant and handle the keys, so the row needs neither
    // focus nor its own key handler.
    // biome-ignore lint/a11y/useFocusableInteractive: see above.
    // biome-ignore lint/a11y/useKeyWithClickEvents: see above.
    <div
      id={select.optionId(value)}
      role="option"
      aria-selected={selected}
      aria-disabled={disabled || undefined}
      data-value={value}
      data-active={active || undefined}
      onPointerMove={() => {
        if (!disabled && !active) select.setActiveValue(value);
      }}
      onClick={() => {
        if (!disabled) select.choose(value);
      }}
      className={cn(
        "relative flex cursor-pointer select-none items-center gap-2.5 rounded-xl px-3 py-2 text-sm",
        disabled && "cursor-not-allowed opacity-40",
        className,
      )}
    >
      {active ? (
        <motion.span
          aria-hidden="true"
          layoutId={highlightId}
          transition={highlightTransition(reduce)}
          className="absolute inset-0 rounded-xl bg-muted"
        />
      ) : null}
      {Icon ? (
        <Icon className="relative size-4 shrink-0 text-muted-foreground" />
      ) : null}
      <span className="relative min-w-0 flex-1">
        <span className="block truncate">{children}</span>
        {description ? (
          <span className="block truncate text-muted-foreground text-xs">
            {description}
          </span>
        ) : null}
      </span>
      <span className="relative grid size-4 shrink-0 place-items-center">
        <AnimatePresence initial={false}>
          {selected ? (
            <motion.span
              key="check"
              initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.4 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, transition: { duration: 0.08 } }}
              transition={reduce ? { duration: 0.1 } : SPRING_SWAP}
              className="absolute"
            >
              <Check aria-hidden="true" className="size-4" strokeWidth={2.25} />
            </motion.span>
          ) : null}
        </AnimatePresence>
      </span>
    </div>
  );
}

export type AnimatedSelectGroupProps = {
  /** Heading shown above the group's items. */
  label: string;
  children: ReactNode;
  className?: string;
};

/** Items under a heading. The heading hides when a search empties the group. */
export function AnimatedSelectGroup({
  label,
  children,
  className,
}: AnimatedSelectGroupProps) {
  const collecting = useContext(CollectingContext);
  const headingId = useId();
  const [visible, setVisible] = useState<Record<string, boolean>>({});
  const report = useCallback((value: string, shown: boolean) => {
    setVisible((current) =>
      current[value] === shown ? current : { ...current, [value]: shown },
    );
  }, []);
  const context = useMemo(() => ({ report }), [report]);
  const empty = !Object.values(visible).some(Boolean);

  return (
    <GroupContext.Provider value={context}>
      {collecting ? (
        children
      ) : (
        // biome-ignore lint/a11y/useSemanticElements: a listbox group, which <fieldset> is not.
        <div
          role="group"
          aria-labelledby={headingId}
          className={cn(empty && "hidden", className)}
        >
          <p
            id={headingId}
            className="px-3 pt-2 pb-1 text-muted-foreground text-xs"
          >
            {label}
          </p>
          {children}
        </div>
      )}
    </GroupContext.Provider>
  );
}

/** A thin rule between items or groups. */
export function AnimatedSelectSeparator({ className }: { className?: string }) {
  const collecting = useContext(CollectingContext);
  const select = useAnimatedSelect("AnimatedSelectSeparator");
  if (collecting || select.query.trim()) return null;
  return <hr className={cn("mx-2 my-1 border-border border-t", className)} />;
}
