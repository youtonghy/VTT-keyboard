import {
  Dialog,
  DialogBackdrop,
  DialogPanel,
  DialogTitle,
} from "@headlessui/react";
import {
  ChevronRight,
  History,
  Info,
  Keyboard,
  Menu,
  MessageSquare,
  Mic,
  Settings,
  ShieldCheck,
  Type,
  X,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { type ReactNode, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/motion/button";
import { EASE_OUT, SPRING_PANEL } from "@/lib/ease";
import { cn } from "@/lib/utils";
import type {
  SettingsNavGroupSpec,
  SettingsSectionId,
} from "@/utils/settingsNavigation";

const MotionPanel = motion.create(DialogPanel);
const MotionBackdrop = motion.create(DialogBackdrop);

const ICON_MAP: Record<SettingsSectionId, LucideIcon> = {
  general: Settings,
  shortcut: Keyboard,
  permissions: ShieldCheck,
  recording: Mic,
  speech: MessageSquare,
  text: Type,
  triggers: Zap,
  history: History,
  about: Info,
};

interface SettingsNavigationProps {
  groups: readonly SettingsNavGroupSpec[];
  active: SettingsSectionId;
  onNavigate: (section: SettingsSectionId) => void;
  version?: string;
  dirty?: boolean;
  mobileHeaderExtra?: ReactNode;
}

export function SettingsNavigation({
  groups,
  active,
  onNavigate,
  version,
  dirty = false,
  mobileHeaderExtra,
}: SettingsNavigationProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const reduce = useReducedMotion();

  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 768px)");
    const closeOnDesktop = () => {
      if (desktop.matches) setOpen(false);
    };
    desktop.addEventListener("change", closeOnDesktop);
    return () => desktop.removeEventListener("change", closeOnDesktop);
  }, []);

  const navigation = (
    <nav aria-label={t("nav.sectionsAria")} className="space-y-6">
      {groups.map((group) => (
        <div key={group.id}>
          <p className="mb-2 px-3 text-xs font-medium uppercase tracking-wide text-muted-foreground">
            {t(group.titleKey)}
          </p>
          <div className="space-y-1">
            {group.items.map(({ id, labelKey }) => {
              const Icon = ICON_MAP[id] ?? Settings;
              const isActive = active === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    onNavigate(id);
                    setOpen(false);
                  }}
                  aria-current={isActive ? "page" : undefined}
                  className={cn(
                    "flex min-h-10 w-full cursor-pointer items-center gap-3 rounded-xl px-3 text-left text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
                    isActive
                      ? "bg-muted font-medium text-foreground"
                      : "text-muted-foreground hover:bg-muted/50 hover:text-foreground",
                  )}
                >
                  <Icon size={17} aria-hidden="true" className="shrink-0" />
                  <span className="min-w-0 flex-1 truncate">{t(labelKey)}</span>
                  {isActive ? (
                    <ChevronRight
                      size={14}
                      aria-hidden="true"
                      className="ml-auto shrink-0"
                    />
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </nav>
  );

  return (
    <>
      <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border px-5 py-3 md:hidden">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="grid size-7 shrink-0 place-items-center rounded-full bg-foreground text-background">
            <Mic aria-hidden="true" className="size-3.5" />
          </span>
          <h1 className="truncate text-base font-medium text-foreground">
            {t("nav.settingsTitle")}
          </h1>
          {dirty ? (
            <span
              className="size-2 shrink-0 rounded-full bg-accent"
              title={t("actions.unsavedChanges")}
              aria-label={t("actions.unsavedChanges")}
            />
          ) : null}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {mobileHeaderExtra}
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => setOpen(true)}
            aria-label={t("nav.openMenu")}
            aria-expanded={open}
            aria-haspopup="dialog"
            className="relative size-9 rounded-full after:absolute after:-inset-1"
          >
            <Menu size={20} />
          </Button>
        </div>
      </div>

      <aside className="hidden min-h-0 flex-col border-r border-border/60 bg-sidebar/50 px-4 py-6 md:flex">
        <div className="mb-6 flex items-center gap-2.5 px-3">
          <span className="grid size-7 shrink-0 place-items-center rounded-full bg-foreground text-background">
            <Mic aria-hidden="true" className="size-3.5" />
          </span>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-sm font-semibold tracking-tight text-foreground">
              VTT Keyboard
            </h1>
            {version ? (
              <p className="truncate text-[11px] text-muted-foreground">
                v{version}
              </p>
            ) : null}
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto pr-1">{navigation}</div>
      </aside>

      <AnimatePresence initial={false}>
        {open ? (
          <Dialog open onClose={setOpen} className="fixed inset-0 z-[100]">
            <MotionBackdrop
              className="fixed inset-0 bg-foreground/20"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: reduce ? 0 : 0.18, ease: EASE_OUT }}
            />
            <MotionPanel
              className="fixed inset-y-0 left-0 flex w-72 max-w-[calc(100%-3rem)] flex-col rounded-r-2xl bg-background p-5 text-foreground shadow-xl"
              initial={{ x: reduce ? 0 : "-100%", opacity: reduce ? 0 : 1 }}
              animate={{ x: 0, opacity: 1 }}
              exit={{ x: reduce ? 0 : "-100%", opacity: reduce ? 0 : 1 }}
              transition={reduce ? { duration: 0 } : SPRING_PANEL}
            >
              <div className="mb-6 flex shrink-0 items-center justify-between px-3">
                <DialogTitle className="text-lg font-medium">
                  {t("nav.settingsTitle")}
                </DialogTitle>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={t("nav.closeMenu")}
                  onClick={() => setOpen(false)}
                  className="relative size-9 rounded-full after:absolute after:-inset-1"
                >
                  <X size={19} />
                </Button>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto pb-5">
                {navigation}
              </div>
              {version ? (
                <p className="shrink-0 px-3 pt-2 text-xs text-muted-foreground">
                  VTT Keyboard · v{version}
                </p>
              ) : null}
            </MotionPanel>
          </Dialog>
        ) : null}
      </AnimatePresence>
    </>
  );
}
