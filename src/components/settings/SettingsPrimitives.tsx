import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { type ReactNode, useId } from "react";
import type { LucideIcon } from "lucide-react";
import { Button } from "@/components/motion/button";
import { Switch } from "@/components/motion/switch";
import { EASE_OUT } from "@/lib/ease";
import { cn } from "@/lib/utils";

interface SettingsPageHeaderProps {
  title: string;
  description?: string;
  actions?: ReactNode;
  className?: string;
}

/** beUI Pro settings-profile page header: calm title + supporting description. */
export function SettingsPageHeader({
  title,
  description,
  actions,
  className,
}: SettingsPageHeaderProps) {
  return (
    <header
      className={cn(
        "mb-8 flex flex-wrap items-start justify-between gap-4",
        className,
      )}
    >
      <div className="min-w-0 flex-1">
        <h2 className="text-xl font-medium tracking-tight text-foreground">
          {title}
        </h2>
        {description ? (
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">
            {description}
          </p>
        ) : null}
      </div>
      {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
    </header>
  );
}

interface SettingsSectionProps {
  id?: string;
  title?: string;
  description?: string;
  bordered?: boolean;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}

/** Open, divider-separated section matching beUI Pro settings-profile. */
export function SettingsSection({
  id,
  title,
  description,
  bordered = false,
  actions,
  children,
  className,
}: SettingsSectionProps) {
  return (
    <section
      id={id}
      className={cn(
        "scroll-mt-6",
        bordered ? "border-t border-border py-7" : "pb-7",
        className,
      )}
    >
      {title || description || actions ? (
        <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            {title ? (
              <h3 className="text-base font-medium tracking-tight text-foreground">
                {title}
              </h3>
            ) : null}
            {description ? (
              <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted-foreground">
                {description}
              </p>
            ) : null}
          </div>
          {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
        </div>
      ) : null}
      <div className="space-y-6">{children}</div>
    </section>
  );
}

interface SettingsFieldRowProps {
  label: string;
  htmlFor?: string;
  hint?: ReactNode;
  children: ReactNode;
  className?: string;
}

/** Two-column horizontal field row from beUI Pro settings-profile. */
export function SettingsFieldRow({
  label,
  htmlFor,
  hint,
  children,
  className,
}: SettingsFieldRowProps) {
  return (
    <div
      className={cn(
        "grid max-w-2xl items-start gap-2 sm:grid-cols-[11rem_minmax(0,1fr)] sm:gap-6",
        className,
      )}
    >
      {label ? (
        <label
          htmlFor={htmlFor}
          className="text-sm font-medium text-foreground sm:pt-2.5"
        >
          {label}
        </label>
      ) : (
        <span aria-hidden="true" className="hidden sm:block" />
      )}
      <div className="min-w-0">
        {children}
        {hint ? (
          <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
            {hint}
          </p>
        ) : null}
      </div>
    </div>
  );
}

interface SettingsToggleRowProps {
  icon?: LucideIcon;
  title: string;
  description?: ReactNode;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  className?: string;
}

/** Icon-medallion feature toggle row from beUI Pro settings-profile. */
export function SettingsToggleRow({
  icon: Icon,
  title,
  description,
  checked,
  onCheckedChange,
  disabled,
  className,
}: SettingsToggleRowProps) {
  return (
    <div className={cn("flex items-start gap-3.5", className)}>
      {Icon ? (
        <span
          aria-hidden="true"
          className="flex size-10 shrink-0 items-center justify-center rounded-full border border-border text-foreground"
        >
          <Icon size={18} />
        </span>
      ) : null}
      <div className="min-w-0 flex-1 pt-0.5">
        <h4 className="text-sm font-medium text-foreground">{title}</h4>
        {description ? (
          <p className="mt-1 max-w-xl text-sm leading-relaxed text-muted-foreground">
            {description}
          </p>
        ) : null}
      </div>
      <Switch
        ariaLabel={title}
        checked={checked}
        onCheckedChange={onCheckedChange}
        disabled={disabled}
        className="min-h-10 shrink-0"
      />
    </div>
  );
}

interface SettingsActionRowProps {
  icon?: LucideIcon;
  title: string;
  description?: ReactNode;
  badge?: ReactNode;
  actions?: ReactNode;
  className?: string;
}

/** Icon-medallion row with right-aligned action buttons. */
export function SettingsActionRow({
  icon: Icon,
  title,
  description,
  badge,
  actions,
  className,
}: SettingsActionRowProps) {
  return (
    <div
      className={cn(
        "grid items-start gap-3.5",
        Icon
          ? "grid-cols-[2.5rem_minmax(0,1fr)] sm:grid-cols-[2.5rem_minmax(0,1fr)_auto]"
          : "grid-cols-1 sm:grid-cols-[minmax(0,1fr)_auto]",
        className,
      )}
    >
      {Icon ? (
        <span
          aria-hidden="true"
          className="flex size-10 shrink-0 items-center justify-center rounded-full border border-border text-foreground"
        >
          <Icon size={18} />
        </span>
      ) : null}
      <div className="min-w-0 flex-1 pt-0.5">
        <div className="flex flex-wrap items-center gap-2">
          <h4 className="text-sm font-medium text-foreground">{title}</h4>
          {badge}
        </div>
        {description ? (
          <p className="mt-1 break-words text-sm leading-relaxed text-muted-foreground">
            {description}
          </p>
        ) : null}
      </div>
      {actions ? (
        <div
          className={cn(
            "flex flex-wrap items-center gap-2",
            Icon
              ? "col-start-2 justify-self-start sm:col-start-3 sm:justify-self-end"
              : "justify-self-start sm:justify-self-end",
          )}
        >
          {actions}
        </div>
      ) : null}
    </div>
  );
}

interface SettingsExpandableRowProps {
  icon?: LucideIcon;
  title: string;
  description?: ReactNode;
  badge?: ReactNode;
  expanded: boolean;
  onToggle: () => void;
  actionLabel: string;
  closeLabel: string;
  extraActions?: ReactNode;
  children: ReactNode;
  className?: string;
}

/** Inline-expandable settings row matching beUI Pro settings-profile publishing controls. */
export function SettingsExpandableRow({
  icon: Icon,
  title,
  description,
  badge,
  expanded,
  onToggle,
  actionLabel,
  closeLabel,
  extraActions,
  children,
  className,
}: SettingsExpandableRowProps) {
  const panelId = useId();
  const reduce = useReducedMotion();

  return (
    <div className={cn("scroll-mt-6", className)}>
      <SettingsActionRow
        icon={Icon}
        title={title}
        description={description}
        badge={badge}
        actions={
          <>
            {extraActions}
            <Button
              type="button"
              variant="outline"
              onClick={onToggle}
              aria-expanded={expanded}
              aria-controls={panelId}
              className="h-9 rounded-full px-3 text-xs"
            >
              {expanded ? closeLabel : actionLabel}
            </Button>
          </>
        }
      />
      <AnimatePresence initial={false}>
        {expanded ? (
          <motion.div
            id={panelId}
            initial={{ opacity: 0, y: reduce ? 0 : -5 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: reduce ? 0 : -5 }}
            transition={{ duration: reduce ? 0 : 0.18, ease: EASE_OUT }}
            className={cn(
              "mt-4 max-w-2xl space-y-5",
              Icon && "sm:pl-[3.375rem]",
            )}
          >
            {children}
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
