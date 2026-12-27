import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { TFunction } from "i18next";
import { ScanSearch, ShieldAlert, Sparkles } from "lucide-react";
import { Button } from "@/components/motion/button";
import { CustomSelect } from "../CustomSelect";
import { Field, TextAreaField, ToggleField } from "../FormFields";
import { NumberWheelInput } from "../NumberWheelInput";
import { TagInput } from "../TagInput";
import {
  SettingsActionRow,
  SettingsSection,
  SettingsToggleRow,
} from "./SettingsPrimitives";
import type { CapturedContextPreview } from "../../types/context";
import type {
  ContextCaptureMode,
  Settings,
  SmartContextSettings,
} from "../../types/settings";
import {
  countPreviewChars,
  getSmartContextBindingSummary,
  POLISH_TRIGGER_ID,
} from "../../utils/smartContext";
import { toErrorMessage } from "../../utils";

interface SmartContextSettingsCardProps {
  draft: Settings;
  accessibilityApproved: boolean;
  t: TFunction;
  updateDraft: (updater: (prev: Settings) => Settings) => void;
  onOpenPermissions?: () => void;
  onOpenTriggers?: () => void;
}

const PREVIEW_DELAY_SECONDS = 3;

export function SmartContextSettingsCard({
  draft,
  accessibilityApproved,
  t,
  updateDraft,
  onOpenPermissions,
  onOpenTriggers,
}: SmartContextSettingsCardProps) {
  const smartContext = draft.textProcessing.smartContext;
  const binding = getSmartContextBindingSummary(draft.triggers);

  const [countdown, setCountdown] = useState<number | null>(null);
  const [capturing, setCapturing] = useState(false);
  const [preview, setPreview] = useState<CapturedContextPreview | null>(null);
  const [previewError, setPreviewError] = useState("");
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
      }
    };
  }, []);

  const updateSmartContext = (patch: Partial<SmartContextSettings>) =>
    updateDraft((prev) => ({
      ...prev,
      textProcessing: {
        ...prev.textProcessing,
        smartContext: {
          ...prev.textProcessing.smartContext,
          ...patch,
        },
      },
    }));

  const updatePolishTrigger = (patch: {
    enabled?: boolean;
    autoApply?: boolean;
    useContext?: boolean;
  }) =>
    updateDraft((prev) => ({
      ...prev,
      triggers: prev.triggers.map((card) =>
        card.id === POLISH_TRIGGER_ID ? { ...card, ...patch } : card,
      ),
    }));

  const handlePreviewCapture = async () => {
    if (capturing) {
      return;
    }
    setCapturing(true);
    setPreviewError("");
    setCountdown(PREVIEW_DELAY_SECONDS);

    let remaining = PREVIEW_DELAY_SECONDS;
    timerRef.current = window.setInterval(() => {
      remaining -= 1;
      if (remaining > 0) {
        setCountdown(remaining);
      } else if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
        setCountdown(0);
      }
    }, 1000);

    try {
      const result = await invoke<CapturedContextPreview>(
        "capture_context_preview",
        {
          delayMs: PREVIEW_DELAY_SECONDS * 1000,
          captureMode: smartContext.captureMode,
          maxContextChars: smartContext.maxContextChars,
          excludedApps: smartContext.excludedApps,
        },
      );
      setPreview(result);
    } catch (error) {
      setPreviewError(toErrorMessage(error));
    } finally {
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
      setCountdown(null);
      setCapturing(false);
    }
  };

  return (
    <SettingsSection
      title={t("text.smartContext.title")}
      description={t("text.smartContext.description")}
      bordered
    >
      <SettingsToggleRow
        icon={Sparkles}
        title={t("text.smartContext.enabled")}
        description={t("text.smartContext.enabledHint")}
        checked={smartContext.enabled}
        onCheckedChange={(value) => updateSmartContext({ enabled: value })}
      />

      {smartContext.enabled && !accessibilityApproved ? (
        <div
          role="status"
          className="flex max-w-2xl flex-wrap items-center justify-between gap-3 rounded-2xl border border-warning/30 bg-warning/10 px-4 py-3 text-sm"
        >
          <div className="flex min-w-0 flex-1 items-start gap-2.5">
            <ShieldAlert
              size={18}
              className="mt-0.5 shrink-0 text-warning"
              aria-hidden="true"
            />
            <div className="min-w-0">
              <p className="text-sm font-medium text-foreground">
                {t("text.smartContext.permissionRequiredTitle")}
              </p>
              <p className="mt-0.5 text-xs leading-5 text-muted-foreground">
                {t("text.smartContext.permissionRequiredDescription")}
              </p>
            </div>
          </div>
          {onOpenPermissions ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onOpenPermissions}
            >
              {t("text.smartContext.openPermissions")}
            </Button>
          ) : null}
        </div>
      ) : null}

      {smartContext.enabled ? (
        <>
          <div className="max-w-2xl space-y-3 rounded-2xl border border-border bg-muted/30 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-medium text-foreground">
                <Sparkles
                  size={15}
                  className="text-muted-foreground"
                  aria-hidden="true"
                />
                <span>{t("text.smartContext.polishBindingTitle")}</span>
              </div>
              {onOpenTriggers ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={onOpenTriggers}
                >
                  {t("text.smartContext.manageTriggers")}
                </Button>
              ) : null}
            </div>
            <p className="text-xs leading-5 text-muted-foreground">
              {binding.polishEnabled && binding.polishBound
                ? binding.polishAutoApply
                  ? t("text.smartContext.polishStatusAuto")
                  : t("text.smartContext.polishStatusKeyword", {
                      keyword: binding.polishCard?.keyword || "polish",
                    })
                : t("text.smartContext.polishStatusInactive")}
            </p>
            {binding.polishCard ? (
              <ToggleField
                label={t("text.smartContext.polishAutoApplyToggle")}
                description={t("text.smartContext.polishAutoApplyHint")}
                isSelected={binding.polishAutoApply}
                onChange={(value) =>
                  updatePolishTrigger({
                    enabled: value ? true : binding.polishCard?.enabled,
                    autoApply: value,
                    useContext: value ? true : binding.polishCard?.useContext,
                  })
                }
              />
            ) : null}
          </div>

          <Field label={t("text.smartContext.captureMode")}>
            <CustomSelect
              ariaLabel={t("text.smartContext.captureMode")}
              value={smartContext.captureMode}
              onChange={(value) =>
                updateSmartContext({
                  captureMode: value as ContextCaptureMode,
                })
              }
              options={[
                {
                  value: "balanced",
                  label: t("text.smartContext.captureModeBalanced"),
                },
                {
                  value: "focused",
                  label: t("text.smartContext.captureModeFocused"),
                },
              ]}
            />
          </Field>

          <Field label={t("text.smartContext.maxContextChars")}>
            <NumberWheelInput
              min={300}
              max={4000}
              step={100}
              value={smartContext.maxContextChars}
              onChange={(value) =>
                updateSmartContext({ maxContextChars: value })
              }
            />
          </Field>

          <Field
            label={t("text.smartContext.excludedApps")}
            hint={t("text.smartContext.excludedAppsHint")}
          >
            <TagInput
              values={smartContext.excludedApps}
              placeholder={t("text.smartContext.excludedAppsPlaceholder")}
              onCommit={(nextValues) =>
                updateSmartContext({ excludedApps: nextValues })
              }
            />
          </Field>

          <TextAreaField
            label={t("text.smartContext.customInstructions")}
            value={smartContext.customInstructions}
            onChange={(value) =>
              updateSmartContext({ customInstructions: value })
            }
            rows={2}
          />

          <div className="border-t border-border pt-6">
            <SettingsActionRow
              icon={ScanSearch}
              title={t("text.smartContext.previewTitle")}
              description={t("text.smartContext.previewDescription")}
              actions={
                <Button
                  type="button"
                  variant="outline"
                  onClick={handlePreviewCapture}
                  disabled={capturing}
                  className="h-9 px-3.5 text-xs"
                >
                  <ScanSearch size={14} />
                  {capturing
                    ? countdown && countdown > 0
                      ? t("text.smartContext.previewCountdown", {
                          seconds: countdown,
                        })
                      : t("text.smartContext.previewCapturing")
                    : t("text.smartContext.previewAction")}
                </Button>
              }
            />

            {previewError || preview ? (
              <div className="mt-4 max-w-2xl space-y-3 sm:pl-[3.375rem]">
                {previewError ? (
                  <p className="text-xs text-destructive">{previewError}</p>
                ) : null}

                {preview ? (
                  <div className="grid gap-2 rounded-2xl border border-border bg-muted/20 p-3.5 text-xs">
                    <div className="flex flex-wrap items-center gap-2 text-muted-foreground">
                      <span className="rounded-full bg-muted px-2 py-0.5 font-medium text-foreground">
                        {preview.maxDepthLevel}
                      </span>
                      <span>
                        {preview.appName ||
                          t("text.smartContext.previewUnknownApp")}
                        {preview.bundleId ? ` (${preview.bundleId})` : ""}
                      </span>
                      <span>·</span>
                      <span>
                        {t("text.smartContext.previewStats", {
                          chars: countPreviewChars(preview),
                          elapsedMs: preview.elapsedMs,
                          nodes: preview.visitedNodes,
                        })}
                      </span>
                      {preview.manualAccessibilityEnabled ? (
                        <>
                          <span>·</span>
                          <span>AXManualAccessibility</span>
                        </>
                      ) : null}
                    </div>

                    {preview.skippedReason ? (
                      <p className="text-warning">
                        {t("text.smartContext.previewSkipped", {
                          reason: t(
                            `text.smartContext.skipReasons.${preview.skippedReason}`,
                            {
                              defaultValue: preview.skippedReason,
                            },
                          ),
                        })}
                      </p>
                    ) : (
                      <div className="grid max-h-56 gap-2 overflow-y-auto pr-1 text-foreground">
                        {preview.windowTitle ? (
                          <div>
                            <span className="text-muted-foreground">
                              {t("text.smartContext.previewWindow")}:{" "}
                            </span>
                            <span>{preview.windowTitle}</span>
                          </div>
                        ) : null}
                        {preview.focusedRole ? (
                          <div>
                            <span className="text-muted-foreground">
                              {t("text.smartContext.previewFocused")}:{" "}
                            </span>
                            <span className="font-mono">
                              {preview.focusedRole}
                              {preview.focusedLabel
                                ? ` · ${preview.focusedLabel}`
                                : ""}
                            </span>
                          </div>
                        ) : null}
                        {preview.selectedText ? (
                          <div>
                            <p className="text-muted-foreground">
                              {t("text.smartContext.previewSelected")}:
                            </p>
                            <pre className="mt-1 whitespace-pre-wrap break-words rounded-lg bg-muted/50 p-2 font-mono text-[11px]">
                              {preview.selectedText}
                            </pre>
                          </div>
                        ) : null}
                        {preview.textBeforeCursor || preview.textAfterCursor ? (
                          <div>
                            <p className="text-muted-foreground">
                              {t("text.smartContext.previewCursor")}:
                            </p>
                            <pre className="mt-1 whitespace-pre-wrap break-words rounded-lg bg-muted/50 p-2 font-mono text-[11px]">
                              {`${preview.textBeforeCursor}|${preview.textAfterCursor}`}
                            </pre>
                          </div>
                        ) : null}
                        {preview.nearbyTexts.length > 0 ? (
                          <div>
                            <p className="text-muted-foreground">
                              {t("text.smartContext.previewNearby")}:
                            </p>
                            <ul className="mt-1 grid gap-1 rounded-lg bg-muted/50 p-2">
                              {preview.nearbyTexts.map((line, index) => (
                                <li key={index} className="break-words">
                                  • {line}
                                </li>
                              ))}
                            </ul>
                          </div>
                        ) : null}
                        {preview.mainContentTexts.length > 0 ? (
                          <div>
                            <p className="text-muted-foreground">
                              {t("text.smartContext.previewMain")}:
                            </p>
                            <ul className="mt-1 grid gap-1 rounded-lg bg-muted/50 p-2">
                              {preview.mainContentTexts.map((line, index) => (
                                <li key={index} className="break-words">
                                  • {line}
                                </li>
                              ))}
                            </ul>
                          </div>
                        ) : null}
                      </div>
                    )}
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        </>
      ) : null}
    </SettingsSection>
  );
}
