import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { invoke } from "@tauri-apps/api/core";
import { open, save } from "@tauri-apps/plugin-dialog";
import { toast } from "sonner";
import type { SettingsSaveStatus } from "@/components/premium/settings-pages/settings-shared";
import type { CohereTranscriptMode, Settings } from "../types/settings";
import { normalizeAliyunRegion, toErrorMessage } from "../utils";
import {
  getDefaultModelId,
  normalizeLocalModel,
  normalizeSenseVoiceLanguage,
  normalizeSenseVoiceTranscriptMode,
} from "../utils/sensevoice";
import {
  areSettingsEqual,
  type SettingsSectionId,
  validateTriggerCards,
} from "../utils/settingsNavigation";

interface UseSettingsSyncParams {
  settings: Settings | null;
  setSettings: (s: Settings) => void;
  saveSettings: (s: Settings) => Promise<Settings>;
  syncAutostart: (enabled: boolean) => Promise<boolean>;
}

export interface SaveDraftResult {
  ok: boolean;
  invalidSection?: SettingsSectionId;
}

export interface SenseVoiceConfigPatch {
  enabled?: boolean;
  installed?: boolean;
  localModel?: string;
  modelId?: string;
  language?: string;
  transcriptMode?: CohereTranscriptMode;
}

export function normalizeSettingsDraft(s: Settings): Settings {
  const normalizedLocalModel = normalizeLocalModel(s.sensevoice.localModel);
  const normalizedAliyunRegion = normalizeAliyunRegion(s.aliyun.region);
  const effectiveAliyunRegion =
    s.provider === "aliyun-paraformer" ? "beijing" : normalizedAliyunRegion;
  return {
    ...s,
    sensevoice: {
      ...s.sensevoice,
      localModel: normalizedLocalModel,
      modelId: getDefaultModelId(normalizedLocalModel),
      language: normalizeSenseVoiceLanguage(
        s.sensevoice.language,
        normalizedLocalModel,
      ),
      transcriptMode: normalizeSenseVoiceTranscriptMode(
        s.sensevoice.transcriptMode,
      ),
    },
    aliyun: {
      ...s.aliyun,
      region: effectiveAliyunRegion,
      apiKeys: {
        beijing: s.aliyun.apiKeys.beijing ?? "",
        singapore: s.aliyun.apiKeys.singapore ?? "",
      },
      asr: {
        ...s.aliyun.asr,
        vocabularyId: s.aliyun.asr.vocabularyId ?? "",
      },
      paraformer: {
        ...s.aliyun.paraformer,
        vocabularyId: s.aliyun.paraformer.vocabularyId ?? "",
        languageHints: s.aliyun.paraformer.languageHints ?? [],
      },
    },
  };
}

export function useSettingsSync({
  settings,
  setSettings,
  saveSettings,
  syncAutostart,
}: UseSettingsSyncParams) {
  const { t } = useTranslation();
  const [draft, setDraftState] = useState<Settings | null>(null);
  const [baseline, setBaseline] = useState<Settings | null>(null);
  const [saveStatus, setSaveStatus] = useState<SettingsSaveStatus>("idle");
  const [saveError, setSaveError] = useState("");
  const savingLockRef = useRef(false);
  const skipNextBaselineSync = useRef(false);
  const autostartSyncedOnStartup = useRef(false);

  useEffect(() => {
    if (!settings) return;
    const normalized = normalizeSettingsDraft(settings);
    if (skipNextBaselineSync.current) {
      skipNextBaselineSync.current = false;
      setBaseline(normalized);
      return;
    }
    setBaseline(normalized);
    setDraftState(normalized);
    setSaveStatus("idle");
    setSaveError("");
  }, [settings]);

  useEffect(() => {
    if (!settings || autostartSyncedOnStartup.current) {
      return;
    }
    autostartSyncedOnStartup.current = true;
    void syncAutostart(settings.startup.launchOnBoot).catch((error) => {
      toast.error(
        t("general.launchOnBootSyncError", { error: toErrorMessage(error) }),
      );
    });
  }, [settings, syncAutostart, t]);

  const dirty = useMemo(
    () => !areSettingsEqual(draft, baseline),
    [draft, baseline],
  );

  const updateDraft = useCallback((updater: (prev: Settings) => Settings) => {
    setDraftState((prev) => (prev ? updater(prev) : prev));
    setSaveStatus("idle");
    setSaveError("");
  }, []);

  /**
   * 本地模型切换会立即持久化 sensevoice 字段到后端；同步更新基线中对应字段，
   * 避免未改动其他配置时底部栏误报“有未保存更改”。
   */
  const syncPersistedSenseVoice = useCallback((patch: SenseVoiceConfigPatch) => {
    setBaseline((prev) =>
      prev
        ? {
            ...prev,
            sensevoice: {
              ...prev.sensevoice,
              ...patch,
            },
          }
        : prev,
    );
  }, []);

  const discardDraft = useCallback(() => {
    if (!baseline) return;
    setDraftState(baseline);
    setSaveStatus("idle");
    setSaveError("");
  }, [baseline]);

  const saveDraft = useCallback(async (): Promise<SaveDraftResult> => {
    if (!draft || savingLockRef.current || !dirty) {
      return { ok: true };
    }

    const triggerError = validateTriggerCards(draft.triggers);
    if (triggerError) {
      const message =
        triggerError.kind === "variables"
          ? t("triggers.validationVariables", { title: triggerError.title })
          : triggerError.kind === "keyword"
            ? t("triggers.validationKeyword", { title: triggerError.title })
            : t("triggers.validationKeywordPlaceholder", {
                title: triggerError.title,
              });
      setSaveStatus("error");
      setSaveError(message);
      toast.error(message);
      return { ok: false, invalidSection: "triggers" };
    }

    savingLockRef.current = true;
    setSaveStatus("saving");
    setSaveError("");
    try {
      const persisted = await saveSettings({ ...draft });
      const normalizedPersisted = normalizeSettingsDraft(persisted);
      skipNextBaselineSync.current = true;
      setBaseline(normalizedPersisted);
      setDraftState(normalizedPersisted);

      try {
        await syncAutostart(normalizedPersisted.startup.launchOnBoot);
      } catch (error) {
        const message = t("general.launchOnBootSyncError", {
          error: toErrorMessage(error),
        });
        setSaveStatus("error");
        setSaveError(message);
        toast.error(message);
        return { ok: false };
      }

      setSaveStatus("saved");
      toast.success(t("actions.saveSuccess"));
      return { ok: true };
    } catch (err) {
      const message = `${t("actions.saveError")}: ${toErrorMessage(err)}`;
      setSaveStatus("error");
      setSaveError(message);
      toast.error(message);
      return { ok: false };
    } finally {
      savingLockRef.current = false;
    }
  }, [dirty, draft, saveSettings, syncAutostart, t]);

  const handleImport = useCallback(async () => {
    const path = await open({
      multiple: false,
      filters: [{ name: "JSON", extensions: ["json"] }],
    });
    const selected = Array.isArray(path) ? path[0] : path;
    if (!selected) {
      return;
    }
    try {
      const data = await invoke<Settings>("import_settings", { path: selected });
      setSettings(data);
      toast.success(t("data.importSuccess"));
    } catch {
      toast.error(t("data.importError"));
    }
  }, [setSettings, t]);

  const handleExport = useCallback(async () => {
    const path = await save({
      filters: [{ name: "JSON", extensions: ["json"] }],
    });
    if (!path) {
      return;
    }
    try {
      await invoke("export_settings", { path });
      toast.success(t("data.exportSuccess"));
    } catch {
      toast.error(t("data.exportError"));
    }
  }, [t]);

  // 兼容仍消费 DraftEditContext 的子组件（显式保存模式下无需失焦自动提交）。
  const beginDeferredEdit = useCallback(() => {}, []);
  const commitDraft = useCallback(() => {}, []);

  return {
    draft,
    dirty,
    saveStatus,
    saveError,
    updateDraft,
    saveDraft,
    discardDraft,
    syncPersistedSenseVoice,
    beginDeferredEdit,
    commitDraft,
    handleImport,
    handleExport,
  };
}
