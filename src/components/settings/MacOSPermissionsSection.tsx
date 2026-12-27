import type { ReactNode } from "react";
import {
  CheckCircle2,
  CircleAlert,
  ExternalLink,
  Info,
  Keyboard,
  Mic,
  RefreshCw,
  ShieldAlert,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/motion/button";
import { cn } from "@/lib/utils";
import type { TFunction } from "i18next";
import type {
  MacOSPermissionId,
  MacOSPermissionItem,
} from "../../hooks/useMacOSPermissions";
import { isMacOSPermissionApproved } from "../../hooks/useMacOSPermissions";
import {
  SettingsActionRow,
  SettingsPageHeader,
  SettingsSection,
} from "./SettingsPrimitives";

interface MacOSPermissionsSectionProps {
  microphone: MacOSPermissionItem;
  accessibility: MacOSPermissionItem;
  loading: boolean;
  error: string;
  t: TFunction;
  onRefresh: () => void;
  onRequestPermission: (
    permissionId: MacOSPermissionId,
    openGuideAlways?: boolean,
  ) => void;
}

const permissionItems = [
  {
    id: "microphone" as const,
    Icon: Mic,
  },
  {
    id: "accessibility" as const,
    Icon: Keyboard,
  },
];

type NoticeTone = "success" | "warning" | "danger" | "info";

const noticeStyles: Record<
  NoticeTone,
  { className: string; Icon: LucideIcon }
> = {
  success: {
    className: "border-success/25 bg-success/10 text-success",
    Icon: CheckCircle2,
  },
  warning: {
    className: "border-warning/30 bg-warning/10 text-warning",
    Icon: ShieldAlert,
  },
  danger: {
    className: "border-destructive/25 bg-destructive/10 text-destructive",
    Icon: CircleAlert,
  },
  info: {
    className: "border-border bg-muted/40 text-muted-foreground",
    Icon: Info,
  },
};

function Notice({
  tone,
  title,
  children,
}: {
  tone: NoticeTone;
  title: string;
  children: ReactNode;
}) {
  const { className, Icon } = noticeStyles[tone];
  return (
    <div
      role="status"
      className={cn(
        "flex max-w-2xl gap-3 rounded-2xl border px-4 py-3",
        className,
      )}
    >
      <Icon size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
      <div className="min-w-0">
        <p className="text-sm font-medium text-foreground">{title}</p>
        <p className="mt-0.5 text-xs leading-5 text-muted-foreground">
          {children}
        </p>
      </div>
    </div>
  );
}

export function MacOSPermissionsSection({
  microphone,
  accessibility,
  loading,
  error,
  t,
  onRefresh,
  onRequestPermission,
}: MacOSPermissionsSectionProps) {
  const permissions = {
    microphone,
    accessibility,
  };
  const hasMissingPermission = permissionItems.some(({ id }) => {
    const item = permissions[id];
    return item.required && !isMacOSPermissionApproved(item.status);
  });
  const accessibilityMissing =
    accessibility.required && !isMacOSPermissionApproved(accessibility.status);

  return (
    <>
      <SettingsPageHeader
        title={t("permissions.title")}
        description={t("permissions.description")}
        actions={
          <Button
            type="button"
            variant="outline"
            onClick={onRefresh}
            disabled={loading}
            className="h-9 px-3.5 text-xs"
          >
            <RefreshCw size={14} className={cn(loading && "animate-spin")} />
            {t("permissions.refresh")}
          </Button>
        }
      />

      <SettingsSection>
        <div className="space-y-3">
          {hasMissingPermission ? (
            <Notice tone="warning" title={t("permissions.missingTitle")}>
              {t("permissions.missingDescription")}
            </Notice>
          ) : (
            <Notice tone="success" title={t("permissions.readyTitle")}>
              {t("permissions.readyDescription")}
            </Notice>
          )}

          {error ? (
            <Notice tone="danger" title={t("permissions.refreshErrorTitle")}>
              {error}
            </Notice>
          ) : null}

          {accessibilityMissing ? (
            <Notice tone="info" title={t("permissions.accessibilityHelpTitle")}>
              {t("permissions.accessibilityHelpDescription")}
            </Notice>
          ) : null}
        </div>
      </SettingsSection>

      <SettingsSection bordered>
        <div className="space-y-7">
          {permissionItems.map(({ id, Icon }) => {
            const item = permissions[id];
            const approved = isMacOSPermissionApproved(item.status);
            const chipLabel = approved
              ? t("permissions.status.approved")
              : t(`permissions.status.${item.status}`, {
                  defaultValue: t("permissions.status.unknown"),
                });
            const isAccessibility = id === "accessibility";

            return (
              <SettingsActionRow
                key={id}
                icon={Icon}
                title={t(`permissions.items.${id}.title`)}
                description={t(`permissions.items.${id}.description`)}
                badge={
                  <span
                    className={cn(
                      "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium",
                      approved
                        ? "bg-success/10 text-success"
                        : "bg-warning/10 text-warning",
                    )}
                  >
                    {approved ? (
                      <CheckCircle2 size={12} />
                    ) : (
                      <ShieldAlert size={12} />
                    )}
                    {chipLabel}
                  </span>
                }
                actions={
                  approved ? (
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() =>
                        onRequestPermission(id, isAccessibility)
                      }
                      disabled={loading}
                      className="h-9 px-3.5 text-xs"
                    >
                      {isAccessibility ? (
                        <>
                          <ExternalLink size={13} />
                          {t("permissions.openDragHelper")}
                        </>
                      ) : (
                        t("permissions.checkAgain")
                      )}
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      variant="primary"
                      onClick={() => onRequestPermission(id, false)}
                      disabled={loading}
                      className="h-9 px-4 text-xs"
                    >
                      <ExternalLink size={13} />
                      {t("permissions.allow")}
                    </Button>
                  )
                }
              />
            );
          })}
        </div>
      </SettingsSection>
    </>
  );
}
