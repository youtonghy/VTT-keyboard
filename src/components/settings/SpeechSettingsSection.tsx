import type { TFunction } from "i18next";
import { Download, Play, RefreshCw, Square, Trash2 } from "lucide-react";
import { Button } from "@/components/motion/button";
import { CustomSelect } from "../CustomSelect";
import { Field, InputField, ToggleField } from "../FormFields";
import { NumberWheelInput } from "../NumberWheelInput";
import { SettingsPageHeader, SettingsSection } from "./SettingsPrimitives";
import type {
  SenseVoiceProgress,
  SenseVoiceStatus,
} from "../../hooks/useSenseVoice";
import type { CohereTranscriptMode, Settings } from "../../types/settings";
import { listToString, normalizeAliyunRegion, parseList } from "../../utils";
import {
  defaultModelKeyForFamily,
  formatBytes,
  getDefaultModelId,
  isMetalGpuLocalModel,
  isStreamingLocalModel,
  LANGUAGE_OPTIONS,
  languageOptionsFor,
  LOCAL_MODEL_FAMILIES,
  modelSizesFor,
  normalizeLocalModel,
  normalizeSenseVoiceLanguage,
  normalizeSenseVoiceTranscriptMode,
  specForLocalModel,
  supportsTranscriptMode,
  TRANSCRIPT_MODE_OPTIONS,
} from "../../utils/sensevoice";

const isAliyunProvider = (provider: Settings["provider"]) =>
  provider === "aliyun-asr" || provider === "aliyun-paraformer";

interface SpeechSettingsSectionProps {
  draft: Settings;
  t: TFunction;
  updateDraft: (updater: (prev: Settings) => Settings) => void;
  sensevoiceStatus: SenseVoiceStatus;
  sensevoiceProgress: SenseVoiceProgress | null;
  sensevoiceLogLines: string[];
  sensevoiceLogsExpanded: boolean;
  setSensevoiceLogsExpanded: (updater: (prev: boolean) => boolean) => void;
  sensevoiceLoading: boolean;
  cohereMetalSupported: boolean;
  handleSenseVoicePrepare: () => void;
  handleSenseVoiceStart: () => void;
  handleSenseVoiceStop: () => void;
  handleSenseVoiceRemoveModel: () => void;
  handleSenseVoiceConfigSave: (patch: {
    enabled?: boolean;
    installed?: boolean;
    localModel?: string;
    modelId?: string;
    language?: string;
    transcriptMode?: CohereTranscriptMode;
  }) => Promise<void>;
  refreshSenseVoiceStatus: () => Promise<unknown>;
}

export function SpeechSettingsSection({
  draft,
  t,
  updateDraft,
  sensevoiceStatus,
  sensevoiceProgress,
  sensevoiceLogLines,
  sensevoiceLogsExpanded,
  setSensevoiceLogsExpanded,
  sensevoiceLoading,
  cohereMetalSupported,
  handleSenseVoicePrepare,
  handleSenseVoiceStart,
  handleSenseVoiceStop,
  handleSenseVoiceRemoveModel,
  handleSenseVoiceConfigSave,
  refreshSenseVoiceStatus,
}: SpeechSettingsSectionProps) {
  const privacyModeEnabled = draft.privacy.enabled;
  const providerGroups = privacyModeEnabled
    ? [
        {
          label: t("speech.categoryLocal"),
          options: [{ value: "sensevoice", label: t("speech.sensevoice") }],
        },
      ]
    : [
        {
          label: t("speech.categoryCloud"),
          options: [
            { value: "openai", label: "OpenAI" },
            { value: "volcengine", label: t("speech.volcengine") },
            { value: "aliyun-asr", label: t("speech.aliyunAsr") },
            { value: "aliyun-paraformer", label: t("speech.aliyunParaformer") },
          ],
        },
        {
          label: t("speech.categoryLocal"),
          options: [{ value: "sensevoice", label: t("speech.sensevoice") }],
        },
      ];
  const localModelFamilyOptions = LOCAL_MODEL_FAMILIES.map((family) => ({
    value: family.key,
    label: t(family.labelKey),
  }));

  return (
    <>
      <SettingsPageHeader
        title={t("speech.title")}
        description={t("speech.description")}
      />

      <SettingsSection>
        <Field
          label={t("speech.provider")}
          hint={privacyModeEnabled ? t("speech.privacyModeLocalOnly") : undefined}
        >
          <CustomSelect
            ariaLabel={t("speech.provider")}
            value={draft.provider}
            onChange={(value) =>
              updateDraft((prev) => ({
                ...prev,
                provider: privacyModeEnabled
                  ? "sensevoice"
                  : (value as Settings["provider"]),
                aliyun: isAliyunProvider(value as Settings["provider"])
                  ? {
                      ...prev.aliyun,
                      region:
                        value === "aliyun-paraformer"
                          ? "beijing"
                          : normalizeAliyunRegion(prev.aliyun.region),
                    }
                  : prev.aliyun,
              }))
            }
            groups={providerGroups}
          />
        </Field>
      </SettingsSection>

      {draft.provider === "openai" ? (
        <SettingsSection title="OpenAI" bordered>
          <InputField
            label={t("openai.apiBase")}
            value={draft.openai.apiBase}
            onChange={(value) =>
              updateDraft((prev) => ({
                ...prev,
                openai: { ...prev.openai, apiBase: value },
              }))
            }
          />
          <InputField
            label={t("openai.apiKey")}
            value={draft.openai.apiKey}
            type="password"
            onChange={(value) =>
              updateDraft((prev) => ({
                ...prev,
                openai: { ...prev.openai, apiKey: value },
              }))
            }
          />
          <InputField
            label={t("speech.model")}
            value={draft.openai.speechToText.model}
            onChange={(value) =>
              updateDraft((prev) => ({
                ...prev,
                openai: {
                  ...prev.openai,
                  speechToText: {
                    ...prev.openai.speechToText,
                    model: value,
                  },
                },
              }))
            }
          />
          <InputField
            label={t("speech.language")}
            value={draft.openai.speechToText.language}
            onChange={(value) =>
              updateDraft((prev) => ({
                ...prev,
                openai: {
                  ...prev.openai,
                  speechToText: {
                    ...prev.openai.speechToText,
                    language: value,
                  },
                },
              }))
            }
          />
          <InputField
            label={t("speech.prompt")}
            value={draft.openai.speechToText.prompt}
            onChange={(value) =>
              updateDraft((prev) => ({
                ...prev,
                openai: {
                  ...prev.openai,
                  speechToText: {
                    ...prev.openai.speechToText,
                    prompt: value,
                  },
                },
              }))
            }
          />
          <InputField
            label={t("speech.responseFormat")}
            value={draft.openai.speechToText.responseFormat}
            onChange={(value) =>
              updateDraft((prev) => ({
                ...prev,
                openai: {
                  ...prev.openai,
                  speechToText: {
                    ...prev.openai.speechToText,
                    responseFormat: value,
                  },
                },
              }))
            }
          />
          <Field label={t("speech.temperature")}>
            <NumberWheelInput
              step={0.1}
              value={draft.openai.speechToText.temperature}
              onChange={(value) =>
                updateDraft((prev) => ({
                  ...prev,
                  openai: {
                    ...prev.openai,
                    speechToText: {
                      ...prev.openai.speechToText,
                      temperature: value,
                    },
                  },
                }))
              }
            />
          </Field>
          <InputField
            label={t("speech.chunkingStrategy")}
            value={draft.openai.speechToText.chunkingStrategy}
            onChange={(value) =>
              updateDraft((prev) => ({
                ...prev,
                openai: {
                  ...prev.openai,
                  speechToText: {
                    ...prev.openai.speechToText,
                    chunkingStrategy: value,
                  },
                },
              }))
            }
          />
          <InputField
            label={t("speech.timestampGranularities")}
            value={listToString(
              draft.openai.speechToText.timestampGranularities,
            )}
            onChange={(value) =>
              updateDraft((prev) => ({
                ...prev,
                openai: {
                  ...prev.openai,
                  speechToText: {
                    ...prev.openai.speechToText,
                    timestampGranularities: parseList(value),
                  },
                },
              }))
            }
          />
          <InputField
            label={t("speech.include")}
            value={listToString(draft.openai.speechToText.include)}
            onChange={(value) =>
              updateDraft((prev) => ({
                ...prev,
                openai: {
                  ...prev.openai,
                  speechToText: {
                    ...prev.openai.speechToText,
                    include: parseList(value),
                  },
                },
              }))
            }
          />
          <InputField
            label={t("speech.knownSpeakerNames")}
            value={listToString(draft.openai.speechToText.knownSpeakerNames)}
            onChange={(value) =>
              updateDraft((prev) => ({
                ...prev,
                openai: {
                  ...prev.openai,
                  speechToText: {
                    ...prev.openai.speechToText,
                    knownSpeakerNames: parseList(value),
                  },
                },
              }))
            }
          />
          <InputField
            label={t("speech.knownSpeakerReferences")}
            value={listToString(
              draft.openai.speechToText.knownSpeakerReferences,
            )}
            onChange={(value) =>
              updateDraft((prev) => ({
                ...prev,
                openai: {
                  ...prev.openai,
                  speechToText: {
                    ...prev.openai.speechToText,
                    knownSpeakerReferences: parseList(value),
                  },
                },
              }))
            }
          />
          <ToggleField
            label={t("speech.stream")}
            isSelected={draft.openai.speechToText.stream}
            onChange={(value) =>
              updateDraft((prev) => ({
                ...prev,
                openai: {
                  ...prev.openai,
                  speechToText: {
                    ...prev.openai.speechToText,
                    stream: value,
                  },
                },
              }))
            }
          />
        </SettingsSection>
      ) : null}

      {draft.provider === "volcengine" ? (
        <SettingsSection title={t("speech.volcengine")} bordered>
          <InputField
            label={t("volcengine.appId")}
            value={draft.volcengine.appId}
            onChange={(value) =>
              updateDraft((prev) => ({
                ...prev,
                volcengine: { ...prev.volcengine, appId: value },
              }))
            }
          />
          <InputField
            label={t("volcengine.accessToken")}
            value={draft.volcengine.accessToken}
            type="password"
            onChange={(value) =>
              updateDraft((prev) => ({
                ...prev,
                volcengine: { ...prev.volcengine, accessToken: value },
              }))
            }
          />
          <Field label={t("volcengine.language")}>
            <CustomSelect
              ariaLabel={t("volcengine.language")}
              value={draft.volcengine.language}
              onChange={(value) =>
                updateDraft((prev) => ({
                  ...prev,
                  volcengine: { ...prev.volcengine, language: value },
                }))
              }
              options={[
                { value: "zh-CN", label: t("volcengine.langZhCN") },
                { value: "zh-TW", label: t("volcengine.langZhTW") },
                { value: "en-US", label: t("volcengine.langEnUS") },
                { value: "ja-JP", label: t("volcengine.langJaJP") },
                { value: "ko-KR", label: t("volcengine.langKoKR") },
              ]}
            />
          </Field>
          <ToggleField
            label={t("volcengine.useStreaming")}
            isSelected={draft.volcengine.useStreaming}
            onChange={(value) =>
              updateDraft((prev) => ({
                ...prev,
                volcengine: { ...prev.volcengine, useStreaming: value },
              }))
            }
          />
          <ToggleField
            label={t("volcengine.useFast")}
            isSelected={draft.volcengine.useFast}
            onChange={(value) =>
              updateDraft((prev) => ({
                ...prev,
                volcengine: { ...prev.volcengine, useFast: value },
              }))
            }
          />
        </SettingsSection>
      ) : null}

      {draft.provider === "aliyun-asr" ||
      draft.provider === "aliyun-paraformer" ? (
        <SettingsSection
          title={
            draft.provider === "aliyun-asr"
              ? t("speech.aliyunAsr")
              : t("speech.aliyunParaformer")
          }
          bordered
        >
          {(() => {
            const isParaformer = draft.provider === "aliyun-paraformer";
            const selectedRegion = isParaformer
              ? "beijing"
              : normalizeAliyunRegion(draft.aliyun.region);
            const regionApiKey =
              selectedRegion === "singapore"
                ? draft.aliyun.apiKeys.singapore
                : draft.aliyun.apiKeys.beijing;
            return (
              <>
                <Field
                  label={t("speech.region")}
                  hint={
                    isParaformer ? t("aliyun.paraformerRegionHint") : undefined
                  }
                >
                  <CustomSelect
                    ariaLabel={t("speech.region")}
                    value={selectedRegion}
                    onChange={(value) =>
                      updateDraft((prev) => ({
                        ...prev,
                        aliyun: {
                          ...prev.aliyun,
                          region: isParaformer
                            ? "beijing"
                            : normalizeAliyunRegion(value),
                        },
                      }))
                    }
                    disabled={isParaformer}
                    options={[
                      { value: "beijing", label: t("aliyun.regionBeijing") },
                      {
                        value: "singapore",
                        label: t("aliyun.regionSingapore"),
                      },
                    ]}
                  />
                </Field>
                <InputField
                  label={t("aliyun.apiKey")}
                  value={regionApiKey}
                  type="password"
                  onChange={(value) =>
                    updateDraft((prev) => {
                      const region = isParaformer
                        ? "beijing"
                        : normalizeAliyunRegion(prev.aliyun.region);
                      return {
                        ...prev,
                        aliyun: {
                          ...prev.aliyun,
                          apiKeys: {
                            ...prev.aliyun.apiKeys,
                            [region]: value,
                          },
                        },
                      };
                    })
                  }
                />
                {isParaformer ? (
                  <>
                    <InputField
                      label={t("aliyun.languageHints")}
                      value={listToString(
                        draft.aliyun.paraformer.languageHints,
                      )}
                      onChange={(value) =>
                        updateDraft((prev) => ({
                          ...prev,
                          aliyun: {
                            ...prev.aliyun,
                            paraformer: {
                              ...prev.aliyun.paraformer,
                              languageHints: parseList(value),
                            },
                          },
                        }))
                      }
                    />
                    <InputField
                      label={t("aliyun.vocabularyId")}
                      value={draft.aliyun.paraformer.vocabularyId}
                      onChange={(value) =>
                        updateDraft((prev) => ({
                          ...prev,
                          aliyun: {
                            ...prev.aliyun,
                            paraformer: {
                              ...prev.aliyun.paraformer,
                              vocabularyId: value,
                            },
                          },
                        }))
                      }
                    />
                  </>
                ) : (
                  <InputField
                    label={t("aliyun.vocabularyId")}
                    value={draft.aliyun.asr.vocabularyId}
                    onChange={(value) =>
                      updateDraft((prev) => ({
                        ...prev,
                        aliyun: {
                          ...prev.aliyun,
                          asr: {
                            ...prev.aliyun.asr,
                            vocabularyId: value,
                          },
                        },
                      }))
                    }
                  />
                )}
              </>
            );
          })()}
        </SettingsSection>
      ) : null}

      {draft.provider === "sensevoice" ? (
        <SettingsSection title={t("speech.sensevoice")} bordered>
          {(() => {
            const installed = sensevoiceStatus.installed;
            const running = sensevoiceStatus.running;
            const state =
              sensevoiceStatus.downloadState || draft.sensevoice.downloadState;
            const lastError =
              sensevoiceStatus.lastError || draft.sensevoice.lastError;
            const progressStage = sensevoiceProgress?.stage ?? "";
            const showProgressBar =
              !!sensevoiceProgress &&
              (progressStage === "prepare" ||
                progressStage === "download" ||
                progressStage === "loading");
            const stageLabelKey =
              progressStage === "loading"
                ? "loading"
                : progressStage === "done"
                  ? "ready"
                  : progressStage === "error"
                    ? "error"
                    : state === "loaded"
                      ? "loaded"
                      : "";
            const busy =
              sensevoiceLoading ||
              progressStage === "prepare" ||
              progressStage === "download" ||
              progressStage === "loading";
            const selectedLocalModel = normalizeLocalModel(
              draft.sensevoice.localModel,
            );
            const selectedSpec = specForLocalModel(selectedLocalModel);
            const sizeOptions = modelSizesFor(selectedSpec.family, {
              cohereMetalSupported,
            }).map((spec) => ({
              value: spec.key,
              label: t(spec.sizeLabelKey),
            }));
            const selectLocalModel = (value: string) => {
              const nextLocalModel = normalizeLocalModel(value);
              if (nextLocalModel === selectedLocalModel) {
                return;
              }
              const nextLanguage = normalizeSenseVoiceLanguage(
                draft.sensevoice.language,
                nextLocalModel,
              );
              const nextModelId = getDefaultModelId(nextLocalModel);
              updateDraft((prev) => ({
                ...prev,
                sensevoice: {
                  ...prev.sensevoice,
                  localModel: nextLocalModel,
                  modelId: nextModelId,
                  language: nextLanguage,
                },
              }));
              void handleSenseVoiceConfigSave({
                localModel: nextLocalModel,
                modelId: nextModelId,
                language: nextLanguage,
              });
            };
            const languageValues = languageOptionsFor(selectedLocalModel);
            const languageOptions = LANGUAGE_OPTIONS.filter((option) =>
              languageValues.includes(option.value),
            ).map((option) => ({
              value: option.value,
              label: t(option.labelKey),
            }));
            const transcriptModeOptions = TRANSCRIPT_MODE_OPTIONS.map(
              (option) => ({
                value: option.value,
                label: t(option.labelKey),
              }),
            );

            return (
              <>
                <div className="flex flex-wrap gap-2 text-xs [&>span]:rounded-full [&>span]:border [&>span]:border-border [&>span]:bg-muted/40 [&>span]:px-3 [&>span]:py-1 [&>span]:text-muted-foreground">
                  <span>
                    {t("sensevoice.installed")}:{" "}
                    {installed ? t("sensevoice.yes") : t("sensevoice.no")}
                  </span>
                  <span>
                    {t("sensevoice.running")}:{" "}
                    {running
                      ? t("sensevoice.runningNow")
                      : t("sensevoice.stopped")}
                  </span>
                  <span>
                    {t("sensevoice.state")}:{" "}
                    {t(`sensevoice.stateMap.${state}`, { defaultValue: state })}
                  </span>
                </div>

                <Field
                  label={t("sensevoice.localModel")}
                  hint={
                    <>
                      {isMetalGpuLocalModel(selectedSpec.key)
                        ? t("sensevoice.nativeMetalHint")
                        : t("sensevoice.nativeCpuHint")}
                      {isStreamingLocalModel(selectedSpec.key)
                        ? ` ${t("sensevoice.streamingHint")}`
                        : ""}
                    </>
                  }
                >
                  <CustomSelect
                    ariaLabel={t("sensevoice.localModel")}
                    value={selectedSpec.family}
                    disabled={busy}
                    onChange={(value) =>
                      selectLocalModel(
                        defaultModelKeyForFamily(value, {
                          cohereMetalSupported,
                        }),
                      )
                    }
                    options={localModelFamilyOptions}
                  />
                </Field>

                {sizeOptions.length > 1 ? (
                  <Field label={t("sensevoice.localModelSize")}>
                    <CustomSelect
                      ariaLabel={t("sensevoice.localModelSize")}
                      value={selectedLocalModel}
                      disabled={busy}
                      onChange={(value) => selectLocalModel(value)}
                      options={sizeOptions}
                    />
                  </Field>
                ) : null}

                {languageOptions.length > 0 ? (
                  <Field label={t("sensevoice.language")}>
                    <CustomSelect
                      ariaLabel={t("sensevoice.language")}
                      value={normalizeSenseVoiceLanguage(
                        draft.sensevoice.language,
                        selectedLocalModel,
                      )}
                      onChange={(value) => {
                        const nextLanguage = normalizeSenseVoiceLanguage(
                          value,
                          selectedLocalModel,
                        );
                        updateDraft((prev) => ({
                          ...prev,
                          sensevoice: {
                            ...prev.sensevoice,
                            language: nextLanguage,
                          },
                        }));
                        void handleSenseVoiceConfigSave({
                          language: nextLanguage,
                        });
                      }}
                      options={languageOptions}
                    />
                  </Field>
                ) : null}

                {supportsTranscriptMode(selectedLocalModel) ? (
                  <Field label={t("sensevoice.transcriptMode")}>
                    <CustomSelect
                      ariaLabel={t("sensevoice.transcriptMode")}
                      value={normalizeSenseVoiceTranscriptMode(
                        draft.sensevoice.transcriptMode,
                      )}
                      onChange={(value) => {
                        const nextMode =
                          normalizeSenseVoiceTranscriptMode(value);
                        updateDraft((prev) => ({
                          ...prev,
                          sensevoice: {
                            ...prev.sensevoice,
                            transcriptMode: nextMode,
                          },
                        }));
                        void handleSenseVoiceConfigSave({
                          transcriptMode: nextMode,
                        });
                      }}
                      options={transcriptModeOptions}
                    />
                  </Field>
                ) : null}

                {showProgressBar ? (
                  <div className="max-w-2xl space-y-1.5">
                    <div className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-muted/40 px-4 py-3 text-sm">
                      <span>{sensevoiceProgress?.message}</span>
                      <span className="tabular-nums text-muted-foreground">
                        {sensevoiceProgress?.percent !== undefined
                          ? `${sensevoiceProgress.percent}%`
                          : ""}
                      </span>
                    </div>
                    {sensevoiceProgress?.downloadedBytes !== undefined ||
                    sensevoiceProgress?.totalBytes !== undefined ? (
                      <p className="text-xs text-muted-foreground">
                        {sensevoiceProgress?.totalBytes !== undefined
                          ? `${formatBytes(sensevoiceProgress?.downloadedBytes)} / ${formatBytes(
                              sensevoiceProgress?.totalBytes,
                            )}`
                          : formatBytes(sensevoiceProgress?.downloadedBytes)}
                      </p>
                    ) : null}
                  </div>
                ) : null}

                {progressStage === "prepare" || progressStage === "download" ? (
                  <p className="max-w-2xl text-xs leading-5 text-muted-foreground">
                    {t("sensevoice.installingHint")}
                  </p>
                ) : null}

                {stageLabelKey ? (
                  <p className="max-w-2xl text-xs leading-5 text-muted-foreground">
                    {t(`sensevoice.stageStatus.${stageLabelKey}`)}
                  </p>
                ) : null}

                {import.meta.env.DEV ? (
                  <p className="max-w-2xl text-xs leading-5 text-muted-foreground">
                    {t("sensevoice.devConsoleHint")}
                  </p>
                ) : null}

                {sensevoiceLogLines.length > 0 ? (
                  <div className="max-w-2xl space-y-2 rounded-2xl border border-border p-3.5">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-sm font-medium">
                        {t("sensevoice.logTitle")}
                      </span>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          setSensevoiceLogsExpanded((prev) => !prev)
                        }
                      >
                        {sensevoiceLogsExpanded
                          ? t("sensevoice.logCollapse")
                          : t("sensevoice.logExpand")}
                      </Button>
                    </div>
                    {sensevoiceLogsExpanded ? (
                      <pre className="max-h-60 overflow-auto whitespace-pre-wrap rounded-xl bg-muted/50 p-3 font-mono text-[11px] leading-5">
                        {sensevoiceLogLines.join("\n")}
                      </pre>
                    ) : null}
                  </div>
                ) : null}

                {lastError ? (
                  <div className="max-w-2xl rounded-2xl border border-destructive/25 bg-destructive/10 px-4 py-3 text-sm text-destructive">
                    {lastError}
                  </div>
                ) : null}

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {!installed ? (
                    <Button
                      type="button"
                      variant="primary"
                      onClick={handleSenseVoicePrepare}
                      disabled={busy}
                      className="h-9 px-4 text-xs"
                    >
                      <Download size={14} />
                      {t("sensevoice.prepare")}
                    </Button>
                  ) : null}
                  {installed && !running ? (
                    <Button
                      type="button"
                      variant="primary"
                      onClick={handleSenseVoiceStart}
                      disabled={busy}
                      className="h-9 px-4 text-xs"
                    >
                      <Play size={14} />
                      {t("sensevoice.load")}
                    </Button>
                  ) : null}
                  {running ? (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={handleSenseVoiceStop}
                      disabled={sensevoiceLoading}
                      className="h-9 px-4 text-xs"
                    >
                      <Square size={14} />
                      {t("sensevoice.unload")}
                    </Button>
                  ) : null}
                  {installed && !running ? (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={handleSenseVoiceRemoveModel}
                      disabled={busy}
                      className="h-9 px-4 text-xs"
                    >
                      <Trash2 size={14} />
                      {t("sensevoice.removeModel")}
                    </Button>
                  ) : null}
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    disabled={busy}
                    onClick={() => void refreshSenseVoiceStatus()}
                    aria-label={t("sensevoice.refresh")}
                  >
                    <RefreshCw size={15} />
                  </Button>
                </div>
              </>
            );
          })()}
        </SettingsSection>
      ) : null}
    </>
  );
}
