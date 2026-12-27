import type { TFunction } from "i18next";
import { CustomSelect } from "../CustomSelect";
import { Field, InputField } from "../FormFields";
import { ModelCombobox } from "../ModelCombobox";
import { NumberWheelInput } from "../NumberWheelInput";
import { SettingsPageHeader, SettingsSection } from "./SettingsPrimitives";
import { SmartContextSettingsCard } from "./SmartContextSettingsCard";
import type { Settings, TextSettings } from "../../types/settings";

interface TextProcessingSettingsSectionProps {
  draft: Settings;
  isMacOS: boolean;
  accessibilityApproved: boolean;
  t: TFunction;
  updateDraft: (updater: (prev: Settings) => Settings) => void;
  onOpenPermissions?: () => void;
  onOpenTriggers?: () => void;
}

export function TextProcessingSettingsSection({
  draft,
  isMacOS,
  accessibilityApproved,
  t,
  updateDraft,
  onOpenPermissions,
  onOpenTriggers,
}: TextProcessingSettingsSectionProps) {
  const provider = draft.textProcessing.provider;
  const textSettings = draft.textProcessing[provider];

  const updateText = (patch: Partial<TextSettings>) =>
    updateDraft((prev) => ({
      ...prev,
      textProcessing: {
        ...prev.textProcessing,
        [prev.textProcessing.provider]: {
          ...prev.textProcessing[prev.textProcessing.provider],
          ...patch,
        },
      },
    }));

  return (
    <>
      <SettingsPageHeader
        title={t("text.title")}
        description={t("text.description")}
      />

      <SettingsSection>
        <Field label={t("text.provider")}>
          <CustomSelect
            ariaLabel={t("text.provider")}
            value={provider}
            onChange={(value) =>
              updateDraft((prev) => ({
                ...prev,
                textProcessing: {
                  ...prev.textProcessing,
                  provider: value as Settings["textProcessing"]["provider"],
                },
              }))
            }
            options={[
              { value: "openai", label: t("text.providerOpenai") },
              { value: "anthropic", label: t("text.providerAnthropic") },
            ]}
          />
        </Field>
        <InputField
          label={t("openai.apiBase")}
          value={textSettings.apiBase}
          onChange={(value) => updateText({ apiBase: value })}
        />
        <InputField
          label={t("openai.apiKey")}
          value={textSettings.apiKey}
          type="password"
          onChange={(value) => updateText({ apiKey: value })}
        />
      </SettingsSection>

      <SettingsSection title={t("text.modelTitle")} bordered>
        <Field label={t("text.model")}>
          <ModelCombobox
            value={textSettings.model}
            onChange={(value) => updateText({ model: value })}
            provider={provider}
            apiBase={textSettings.apiBase}
            apiKey={textSettings.apiKey}
            loadingLabel={t("text.modelLoading")}
          />
        </Field>
        <InputField
          label={t("text.instructions")}
          value={textSettings.instructions}
          onChange={(value) => updateText({ instructions: value })}
        />
        <Field label={t("text.thinking")}>
          <CustomSelect
            ariaLabel={t("text.thinking")}
            value={textSettings.thinking}
            onChange={(value) =>
              updateText({ thinking: value as TextSettings["thinking"] })
            }
            options={[
              { value: "default", label: t("text.thinkingDefault") },
              { value: "on", label: t("text.thinkingOn") },
              { value: "off", label: t("text.thinkingOff") },
            ]}
          />
        </Field>
        <Field label={t("text.temperature")}>
          <NumberWheelInput
            step={0.1}
            value={textSettings.temperature}
            onChange={(value) => updateText({ temperature: value })}
          />
        </Field>
        <Field label={t("text.maxOutputTokens")}>
          <NumberWheelInput
            min={1}
            value={textSettings.maxOutputTokens}
            onChange={(value) => updateText({ maxOutputTokens: value })}
          />
        </Field>
        <Field label={t("text.topP")}>
          <NumberWheelInput
            step={0.1}
            value={textSettings.topP}
            onChange={(value) => updateText({ topP: value })}
          />
        </Field>
      </SettingsSection>

      {isMacOS ? (
        <SmartContextSettingsCard
          draft={draft}
          accessibilityApproved={accessibilityApproved}
          t={t}
          updateDraft={updateDraft}
          onOpenPermissions={onOpenPermissions}
          onOpenTriggers={onOpenTriggers}
        />
      ) : null}
    </>
  );
}
