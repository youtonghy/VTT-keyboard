import { Keyboard } from "lucide-react";
import type { TFunction } from "i18next";
import { Button } from "@/components/motion/button";
import { InputField } from "../FormFields";
import {
  SettingsActionRow,
  SettingsPageHeader,
  SettingsSection,
} from "./SettingsPrimitives";
import type { Settings } from "../../types/settings";

export type WaylandShortcutStatus =
  | { kind: "none" }
  | { kind: "registered"; trigger: string | null }
  | { kind: "unavailable" };

interface ShortcutSettingsSectionProps {
  draft: Settings;
  isCapturing: boolean;
  waylandStatus: WaylandShortcutStatus;
  toggleCommand?: string;
  t: TFunction;
  onStartCapture: () => void;
  updateDraft: (updater: (prev: Settings) => Settings) => void;
}

export function ShortcutSettingsSection({
  draft,
  isCapturing,
  waylandStatus,
  toggleCommand,
  t,
  onStartCapture,
  updateDraft,
}: ShortcutSettingsSectionProps) {
  return (
    <>
      <SettingsPageHeader
        title={t("shortcut.title")}
        description={t("shortcut.description")}
      />

      <SettingsSection>
        <InputField
          label={t("shortcut.key")}
          value={draft.shortcut.key}
          hint={t("shortcut.captureHint")}
          onChange={(value) =>
            updateDraft((prev) => ({
              ...prev,
              shortcut: { ...prev.shortcut, key: value },
            }))
          }
        />

        <div className="border-t border-border pt-6">
          <SettingsActionRow
            icon={Keyboard}
            title={t("shortcut.capture")}
            description={t("shortcut.captureHint")}
            actions={
              <Button
                type="button"
                variant={isCapturing ? "primary" : "outline"}
                onClick={onStartCapture}
                disabled={isCapturing}
                className="h-9 px-4 text-xs"
              >
                {isCapturing ? t("shortcut.capturing") : t("shortcut.capture")}
              </Button>
            }
          />
        </div>

        {waylandStatus.kind === "registered" ? (
          <p className="max-w-2xl rounded-2xl border border-border bg-muted/40 px-4 py-3 text-sm text-muted-foreground">
            {waylandStatus.trigger
              ? t("shortcut.waylandAssigned", { trigger: waylandStatus.trigger })
              : t("shortcut.waylandPending")}
          </p>
        ) : null}

        {waylandStatus.kind === "unavailable" ? (
          <p className="max-w-2xl rounded-2xl border border-border bg-muted/40 px-4 py-3 text-sm text-muted-foreground">
            {t("shortcut.waylandUnavailable", {
              command: toggleCommand ?? "vtt-keyboard --toggle-recording",
            })}
          </p>
        ) : null}
      </SettingsSection>
    </>
  );
}
