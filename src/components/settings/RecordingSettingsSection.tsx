import { Mic, RefreshCw, Square, Volume2 } from "lucide-react";
import { Button } from "@/components/motion/button";
import { cn } from "@/lib/utils";
import type { TFunction } from "i18next";
import type { Settings } from "../../types/settings";
import type {
  AudioInputDevice,
  AudioInputTestResult,
  MicrophonePermissionStatus,
} from "../../hooks/useAudioInputDevices";
import { CustomSelect } from "../CustomSelect";
import { Field } from "../FormFields";
import { NumberWheelInput } from "../NumberWheelInput";
import {
  SettingsActionRow,
  SettingsPageHeader,
  SettingsSection,
} from "./SettingsPrimitives";

interface RecordingSettingsSectionProps {
  draft: Settings;
  devices: AudioInputDevice[];
  devicesError: string;
  devicesLoading: boolean;
  microphonePermissionStatus: MicrophonePermissionStatus;
  inputTestResult: AudioInputTestResult | null;
  inputTestActive: boolean;
  t: TFunction;
  onRefreshDevices: () => void;
  onTestInput: () => void;
  updateDraft: (updater: (previous: Settings) => Settings) => void;
}

const SYSTEM_INPUT_DEVICE = "";

export function RecordingSettingsSection({
  draft,
  devices,
  devicesError,
  devicesLoading,
  microphonePermissionStatus,
  inputTestResult,
  inputTestActive,
  t,
  onRefreshDevices,
  onTestInput,
  updateDraft,
}: RecordingSettingsSectionProps) {
  const selectedInputDeviceName =
    draft.recording.inputDeviceName ?? SYSTEM_INPUT_DEVICE;
  const selectedDevice = devices.find(
    (device) => device.name === selectedInputDeviceName,
  );
  const defaultDevice = devices.find((device) => device.isDefault);
  const level = Math.round((inputTestResult?.peakLevel ?? 0) * 100);
  const permissionTranslationKey =
    microphonePermissionStatus.supported &&
    microphonePermissionStatus.status !== "authorized"
      ? `recording.microphonePermission.${microphonePermissionStatus.status}`
      : "";

  const deviceOptions = [
    {
      value: SYSTEM_INPUT_DEVICE,
      label: t("recording.systemAuto"),
      description: defaultDevice?.name,
    },
    ...devices.map((device) => ({
      value: device.name,
      label: device.name,
      description: device.isDefault ? t("recording.defaultDevice") : undefined,
    })),
  ];

  const deviceHint = selectedDevice
    ? t("recording.selectedDeviceHint", { device: selectedDevice.name })
    : defaultDevice
      ? t("recording.systemDeviceHint", { device: defaultDevice.name })
      : t("recording.systemDeviceFallbackHint");

  return (
    <>
      <SettingsPageHeader
        title={t("recording.title")}
        description={t("recording.description")}
      />

      <SettingsSection>
        <Field label={t("recording.segmentSeconds")}>
          <NumberWheelInput
            min={10}
            value={draft.recording.segmentSeconds}
            onChange={(value) =>
              updateDraft((prev) => ({
                ...prev,
                recording: { ...prev.recording, segmentSeconds: value },
              }))
            }
          />
        </Field>
      </SettingsSection>

      <SettingsSection bordered>
        <SettingsActionRow
          icon={Mic}
          title={t("recording.inputDevice")}
          description={deviceHint}
          actions={
            <Button
              type="button"
              variant="ghost"
              size="icon"
              disabled={devicesLoading}
              onClick={onRefreshDevices}
              aria-label={t("recording.refreshDevices")}
            >
              <RefreshCw
                size={16}
                className={cn(devicesLoading && "animate-spin")}
              />
            </Button>
          }
        />

        <div className="max-w-2xl space-y-5 sm:pl-[3.375rem]">
          <CustomSelect
            ariaLabel={t("recording.inputDevice")}
            value={selectedInputDeviceName}
            options={deviceOptions}
            onChange={(value) =>
              updateDraft((prev) => ({
                ...prev,
                recording: { ...prev.recording, inputDeviceName: value },
              }))
            }
          />

          {devicesError ? (
            <p className="text-xs text-destructive">{devicesError}</p>
          ) : null}
          {permissionTranslationKey ? (
            <p className="text-xs text-warning">
              {t(permissionTranslationKey)}
            </p>
          ) : null}

          <div className="flex flex-wrap items-center gap-4 pt-1">
            <Button
              type="button"
              variant={inputTestActive ? "danger" : "outline"}
              onClick={onTestInput}
              className="h-9 px-3.5 text-xs"
            >
              {inputTestActive ? <Square size={14} /> : <Volume2 size={14} />}
              {inputTestActive
                ? t("recording.stopTestingInput")
                : t("recording.testInput")}
            </Button>
            <div className="grid min-w-48 flex-1 gap-1.5">
              <div className="flex justify-between text-xs text-muted-foreground">
                <span>{t("recording.inputLevel")}</span>
                <span className="tabular-nums">{level}%</span>
              </div>
              <div
                role="progressbar"
                aria-label={t("recording.inputLevel")}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={level}
                className="h-2 overflow-hidden rounded-full bg-muted"
              >
                <div
                  className="h-full rounded-full bg-accent transition-[width] duration-100 ease-out"
                  style={{ width: `${level}%` }}
                />
              </div>
            </div>
          </div>
        </div>
      </SettingsSection>
    </>
  );
}
