import {
  AppWindow,
  CornerDownLeft,
  Download,
  FileJson,
  Power,
  RefreshCw,
  Shield,
  Upload,
} from "lucide-react";
import type { TFunction } from "i18next";
import { Button } from "@/components/motion/button";
import { Field } from "../FormFields";
import { LanguageSwitcher } from "../LanguageSwitcher";
import { SegmentedControl } from "../SegmentedControl";
import {
  SettingsActionRow,
  SettingsPageHeader,
  SettingsSection,
  SettingsToggleRow,
} from "./SettingsPrimitives";
import type { Settings } from "../../types/settings";

interface GeneralSettingsSectionProps {
  draft: Settings;
  isMacOS: boolean;
  isLinux: boolean;
  t: TFunction;
  updateDraft: (updater: (prev: Settings) => Settings) => void;
  onImport: () => void;
  onExport: () => void;
}

export function GeneralSettingsSection({
  draft,
  isMacOS,
  isLinux,
  t,
  updateDraft,
  onImport,
  onExport,
}: GeneralSettingsSectionProps) {
  return (
    <>
      <SettingsPageHeader
        title={t("general.title")}
        description={t("general.description")}
      />

      <SettingsSection title={t("general.appearanceTitle")}>
        <Field label={t("general.theme")}>
          <SegmentedControl
            value={draft.appearance.theme}
            onChange={(value) =>
              updateDraft((prev) => ({
                ...prev,
                appearance: { ...prev.appearance, theme: value },
              }))
            }
            options={[
              { value: "system", label: t("general.themeSystem") },
              { value: "light", label: t("general.themeLight") },
              { value: "dark", label: t("general.themeDark") },
            ]}
          />
        </Field>
        <Field label={t("general.language")}>
          <LanguageSwitcher />
        </Field>
      </SettingsSection>

      <SettingsSection title={t("general.behaviorTitle")} bordered>
        <div className="space-y-7">
          <SettingsToggleRow
            icon={Shield}
            title={t("general.privacyMode")}
            description={t("general.privacyModeHint")}
            checked={draft.privacy.enabled}
            onCheckedChange={(value) =>
              updateDraft((prev) => ({
                ...prev,
                privacy: { ...prev.privacy, enabled: value },
                provider: value ? "sensevoice" : prev.provider,
                startup: value
                  ? { ...prev.startup, autoCheckUpdates: false }
                  : prev.startup,
              }))
            }
          />
          {isMacOS ? (
            <SettingsToggleRow
              icon={AppWindow}
              title={t("general.hideDockIcon")}
              description={t("general.hideDockIconHint")}
              checked={draft.startup.hideDockIcon}
              onCheckedChange={(value) =>
                updateDraft((prev) => ({
                  ...prev,
                  startup: { ...prev.startup, hideDockIcon: value },
                }))
              }
            />
          ) : null}
          <SettingsToggleRow
            icon={Power}
            title={t("general.launchOnBoot")}
            description={t("general.launchOnBootHint")}
            checked={draft.startup.launchOnBoot}
            onCheckedChange={(value) =>
              updateDraft((prev) => ({
                ...prev,
                startup: { ...prev.startup, launchOnBoot: value },
              }))
            }
          />
          <SettingsToggleRow
            icon={RefreshCw}
            title={t("general.autoCheckUpdates")}
            description={t("general.autoCheckUpdatesHint")}
            checked={draft.startup.autoCheckUpdates}
            onCheckedChange={(value) =>
              updateDraft((prev) => ({
                ...prev,
                startup: { ...prev.startup, autoCheckUpdates: value },
              }))
            }
          />
          <SettingsToggleRow
            icon={CornerDownLeft}
            title={t("general.removeNewlines")}
            description={t("general.removeNewlinesHint")}
            checked={draft.output.removeNewlines}
            onCheckedChange={(value) =>
              updateDraft((prev) => ({
                ...prev,
                output: { ...prev.output, removeNewlines: value },
              }))
            }
          />
        </div>
        {isLinux ? (
          <div className="pt-2">
            <Field
              label={t("general.pasteShortcut")}
              hint={t("general.pasteShortcutHint")}
            >
              <SegmentedControl
                value={draft.output.pasteShortcut}
                onChange={(value) =>
                  updateDraft((prev) => ({
                    ...prev,
                    output: {
                      ...prev.output,
                      pasteShortcut:
                        value as Settings["output"]["pasteShortcut"],
                    },
                  }))
                }
                options={[
                  { value: "ctrlV", label: "Ctrl+V" },
                  { value: "ctrlShiftV", label: "Ctrl+Shift+V" },
                  { value: "shiftInsert", label: "Shift+Insert" },
                ]}
              />
            </Field>
          </div>
        ) : null}
      </SettingsSection>

      <SettingsSection title={t("general.outputTitle")} bordered>
        <SettingsActionRow
          icon={FileJson}
          title={t("data.title")}
          description={t("data.description")}
          actions={
            <>
              <Button
                type="button"
                variant="outline"
                onClick={onImport}
                className="h-9 px-3 text-xs"
              >
                <Upload size={14} />
                {t("data.import")}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={onExport}
                className="h-9 px-3 text-xs"
              >
                <Download size={14} />
                {t("data.export")}
              </Button>
            </>
          }
        />
      </SettingsSection>
    </>
  );
}
