import { type FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { getName, getVersion } from "@tauri-apps/api/app";
import { Toaster, toast } from "sonner";
import { SettingsFooter } from "@/components/premium/settings-pages/settings-shared";
import { cn } from "@/lib/utils";
import { HistoryDetailDialog } from "./components/HistoryDetailDialog";
import { TitleBar, UpdateStatusControl } from "./components/TitleBar";
import { AboutSettingsSection } from "./components/settings/AboutSettingsSection";
import { GeneralSettingsSection } from "./components/settings/GeneralSettingsSection";
import { HistorySettingsSection } from "./components/settings/HistorySettingsSection";
import { MacOSPermissionsSection } from "./components/settings/MacOSPermissionsSection";
import { RecordingSettingsSection } from "./components/settings/RecordingSettingsSection";
import { SettingsNavigation } from "./components/settings/SettingsNavigation";
import { ShortcutSettingsSection } from "./components/settings/ShortcutSettingsSection";
import { SpeechSettingsSection } from "./components/settings/SpeechSettingsSection";
import { TextProcessingSettingsSection } from "./components/settings/TextProcessingSettingsSection";
import { TriggersSettingsSection } from "./components/settings/TriggersSettingsSection";
import {
  useAudioInputDevices,
  type AudioInputTestResult,
} from "./hooks/useAudioInputDevices";
import { useAutostart } from "./hooks/useAutostart";
import { DraftEditContext } from "./hooks/useDraftEdit";
import {
  buildPermissionGuideCopy,
  isMacOSPermissionApproved,
  useMacOSPermissions,
  type MacOSPermissionId,
} from "./hooks/useMacOSPermissions";
import { usePersistentBoolean } from "./hooks/usePersistentBoolean";
import { useSenseVoiceManagement } from "./hooks/useSenseVoiceManagement";
import { useSettings } from "./hooks/useSettings";
import { useSettingsSync } from "./hooks/useSettingsSync";
import { useShortcuts } from "./hooks/useShortcuts";
import { useUpdater } from "./hooks/useUpdater";
import type { TranscriptionHistoryItem } from "./types/history";
import type { Settings } from "./types/settings";
import { parseList, toErrorMessage } from "./utils";
import {
  canStartMicrophoneTest,
  unsupportedMacOSPermissionStatus,
} from "./utils/permissions";
import {
  buildSettingsNavGroups,
  resolveVisibleSection,
  type SettingsSectionId,
} from "./utils/settingsNavigation";

const MAX_HISTORY_ITEMS = 200;

const createId = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(16).slice(2)}`;

interface AppInfoPayload {
  buildDate: string;
  platform: string;
  arch: string;
  toggleCommand: string;
}

function App() {
  const { t, i18n } = useTranslation();
  const { settings, setSettings, loading, saveSettings } = useSettings();
  const { syncAutostart } = useAutostart();
  const [activeSection, setActiveSection] =
    useState<SettingsSectionId>("general");
  const contentScrollRef = useRef<HTMLDivElement>(null);
  const [sensevoiceLogsExpanded, setSensevoiceLogsExpanded] =
    usePersistentBoolean("vtt.sensevoice.logs.expanded", false);
  const updater = useUpdater();
  const [appInfo, setAppInfo] = useState<
    ({ name: string; version: string } & AppInfoPayload) | null
  >(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyItems, setHistoryItems] = useState<TranscriptionHistoryItem[]>(
    [],
  );
  const [selectedHistoryItem, setSelectedHistoryItem] =
    useState<TranscriptionHistoryItem | null>(null);
  const [historyRetryingId, setHistoryRetryingId] = useState<string | null>(
    null,
  );
  const [inputTestActive, setInputTestActive] = useState(false);
  const [inputTestResult, setInputTestResult] =
    useState<AudioInputTestResult | null>(null);

  const isMacOS = appInfo?.platform
    ? appInfo.platform === "macos"
    : navigator.userAgent.includes("Mac OS X");
  const isLinux = appInfo?.platform === "linux";
  const showCustomTitleBar = !isMacOS;

  const {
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
  } = useSettingsSync({
    settings,
    setSettings,
    saveSettings,
    syncAutostart,
  });

  const draftEditControls = useMemo(
    () => ({ beginDeferredEdit, commitDraft }),
    [beginDeferredEdit, commitDraft],
  );

  const isSenseVoiceActive =
    activeSection === "speech" && draft?.provider === "sensevoice";
  const isRecordingSectionActive = activeSection === "recording";

  const handlePermissionAutoApproved = useCallback(() => {
    toast.success(t("permissions.requestSuccess"));
  }, [t]);

  const {
    permissions: macOSPermissions,
    loading: macOSPermissionsLoading,
    error: macOSPermissionsError,
    refreshPermissions,
    requestPermission,
  } = useMacOSPermissions(isMacOS, handlePermissionAutoApproved);

  const {
    devices: audioInputDevices,
    error: audioInputDevicesError,
    loading: audioInputDevicesLoading,
    permissionStatus: microphonePermissionStatus,
    refreshDevices,
    testDevice,
  } = useAudioInputDevices(isRecordingSectionActive);

  const {
    sensevoiceStatus,
    sensevoiceProgress,
    sensevoiceLogLines,
    sensevoiceLoading,
    cohereMetalSupported,
    handleSenseVoicePrepare,
    handleSenseVoiceStart,
    handleSenseVoiceStop,
    handleSenseVoiceRemoveModel,
    handleSenseVoiceConfigSave,
    refreshSenseVoiceStatus,
  } = useSenseVoiceManagement({
    isSenseVoiceActive,
    draft,
    onConfigPersisted: syncPersistedSenseVoice,
  });

  const onShortcutCaptured = useCallback(
    (key: string) => {
      updateDraft((prev) => ({
        ...prev,
        shortcut: { ...prev.shortcut, key },
      }));
    },
    [updateDraft],
  );

  const ensureMicrophonePermission = useCallback(async () => {
    if (!isMacOS) {
      return true;
    }

    const nextPermissions = await refreshPermissions();
    if (isMacOSPermissionApproved(nextPermissions.microphone.status)) {
      return true;
    }

    toast.error(
      t("permissions.blocked.microphone", {
        status: t(`permissions.status.${nextPermissions.microphone.status}`, {
          defaultValue: t("permissions.status.unknown"),
        }),
      }),
    );
    setActiveSection("permissions");
    return false;
  }, [isMacOS, refreshPermissions, t]);

  const { isCapturing, setIsCapturing, waylandStatus } = useShortcuts(
    draft?.shortcut.key,
    onShortcutCaptured,
    ensureMicrophonePermission,
  );

  const loadHistory = useCallback(async () => {
    setHistoryLoading(true);
    try {
      const items = await invoke<TranscriptionHistoryItem[]>(
        "get_transcription_history",
      );
      setHistoryItems(items.slice(0, MAX_HISTORY_ITEMS));
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  useEffect(() => {
    const fetchAppInfo = async () => {
      const [name, version, info] = await Promise.all([
        getName(),
        getVersion(),
        invoke<AppInfoPayload>("get_app_info"),
      ]);
      setAppInfo({ name, version, ...info });
    };
    void fetchAppInfo();
  }, []);

  useEffect(() => {
    if (!draft) {
      return;
    }
    const root = document.documentElement;
    if (draft.appearance.theme === "system") {
      const media = window.matchMedia("(prefers-color-scheme: dark)");
      const applyTheme = () => {
        root.setAttribute("data-theme", media.matches ? "dark" : "light");
      };
      applyTheme();
      media.addEventListener("change", applyTheme);
      return () => media.removeEventListener("change", applyTheme);
    }
    root.setAttribute("data-theme", draft.appearance.theme);
  }, [draft?.appearance.theme]);

  useEffect(() => {
    void invoke("set_tray_menu", {
      labels: {
        showSettings: t("tray.showSettings"),
        quit: t("tray.quit"),
      },
    });
  }, [i18n.language, t]);

  useEffect(() => {
    const unlisten = listen<TranscriptionHistoryItem>(
      "transcription-history-appended",
      (event) => {
        setHistoryItems((prev) => {
          if (prev.some((item) => item.id === event.payload.id)) {
            return prev;
          }
          return [event.payload, ...prev].slice(0, MAX_HISTORY_ITEMS);
        });
      },
    );
    return () => {
      void unlisten.then((dispose) => dispose());
    };
  }, []);

  useEffect(() => {
    const unlisten = listen<TranscriptionHistoryItem>(
      "transcription-history-updated",
      (event) => {
        setHistoryItems((prev) =>
          prev.map((item) =>
            item.id === event.payload.id ? event.payload : item,
          ),
        );
        setSelectedHistoryItem((prev) =>
          prev?.id === event.payload.id ? event.payload : prev,
        );
      },
    );
    return () => {
      void unlisten.then((dispose) => dispose());
    };
  }, []);

  useEffect(() => {
    if (activeSection !== "history") {
      setSelectedHistoryItem(null);
      return;
    }
    void loadHistory().catch((error) => {
      toast.error(t("history.loadError", { error: toErrorMessage(error) }));
    });
  }, [activeSection, loadHistory, t]);

  useEffect(() => {
    const unlisten = getCurrentWindow().onFocusChanged(
      ({ payload: focused }) => {
        if (focused && activeSection === "history") {
          void loadHistory().catch((error) => {
            toast.error(
              t("history.loadError", { error: toErrorMessage(error) }),
            );
          });
        }
      },
    );
    return () => {
      void unlisten.then((dispose) => dispose());
    };
  }, [activeSection, loadHistory, t]);

  const navGroups = useMemo(() => buildSettingsNavGroups(isMacOS), [isMacOS]);

  useEffect(() => {
    const visible = resolveVisibleSection(activeSection, isMacOS);
    if (visible !== activeSection) {
      setActiveSection(visible);
    }
  }, [activeSection, isMacOS]);

  useEffect(() => {
    contentScrollRef.current?.scrollTo({ top: 0 });
  }, [activeSection]);

  const updateTrigger = useCallback(
    (
      id: string,
      updater: (
        card: Settings["triggers"][number],
      ) => Settings["triggers"][number],
    ) => {
      updateDraft((prev) => ({
        ...prev,
        triggers: prev.triggers.map((card) =>
          card.id === id ? updater(card) : card,
        ),
      }));
    },
    [updateDraft],
  );

  const moveTrigger = useCallback(
    (from: number, to: number) => {
      updateDraft((prev) => {
        const next = [...prev.triggers];
        const [item] = next.splice(from, 1);
        next.splice(to, 0, item);
        return { ...prev, triggers: next };
      });
    },
    [updateDraft],
  );

  const removeTrigger = useCallback(
    (id: string) => {
      updateDraft((prev) => ({
        ...prev,
        triggers: prev.triggers.filter((card) => card.id !== id || card.locked),
      }));
    },
    [updateDraft],
  );

  const addTrigger = useCallback(() => {
    const newId = createId();
    updateDraft((prev) => ({
      ...prev,
      triggers: [
        ...prev.triggers,
        {
          id: newId,
          title: t("triggers.newTitle"),
          enabled: true,
          autoApply: false,
          locked: false,
          keyword: t("triggers.defaultKeyword"),
          promptTemplate: t("triggers.defaultTemplate"),
          variables: parseList(t("triggers.defaultVariables")),
          useContext: false,
        },
      ],
    }));
    return newId;
  }, [t, updateDraft]);

  useEffect(() => {
    if (!inputTestActive || !draft || activeSection !== "recording") {
      return;
    }

    let cancelled = false;
    const inputDeviceName = draft.recording.inputDeviceName ?? "";

    const runTestLoop = async () => {
      try {
        while (!cancelled) {
          const result = await testDevice(inputDeviceName, 180);
          if (cancelled) {
            return;
          }
          setInputTestResult(result);
        }
      } catch (error) {
        if (!cancelled) {
          toast.error(
            t("recording.testError", { error: toErrorMessage(error) }),
          );
          setInputTestActive(false);
        }
      }
    };

    void runTestLoop();

    return () => {
      cancelled = true;
    };
  }, [activeSection, draft, inputTestActive, t, testDevice]);

  useEffect(() => {
    if (activeSection !== "recording") {
      setInputTestActive(false);
    }
  }, [activeSection]);

  const handleTestAudioInput = () => {
    if (!inputTestActive) {
      void refreshPermissions()
        .then((nextPermissions) => {
          const microphoneStatus =
            nextPermissions.microphone?.status ??
            unsupportedMacOSPermissionStatus.microphone.status;
          if (!canStartMicrophoneTest(isMacOS, microphoneStatus)) {
            toast.error(
              t("permissions.blocked.microphone", {
                status: t(`permissions.status.${microphoneStatus}`, {
                  defaultValue: t("permissions.status.unknown"),
                }),
              }),
            );
            setActiveSection("permissions");
            return;
          }

          setInputTestResult(null);
          setInputTestActive(true);
        })
        .catch((error) => {
          toast.error(
            t("permissions.refreshError", { error: toErrorMessage(error) }),
          );
          setActiveSection("permissions");
        });
      return;
    }

    setInputTestResult(null);
    setInputTestActive(false);
  };

  const handleRefreshPermissions = () => {
    void refreshPermissions().catch((error) => {
      toast.error(
        t("permissions.refreshError", { error: toErrorMessage(error) }),
      );
    });
  };

  const handleRequestPermission = (
    permissionId: MacOSPermissionId,
    openGuideAlways = false,
  ) => {
    const guideCopy = buildPermissionGuideCopy(permissionId, t);
    void requestPermission(permissionId, { guideCopy, openGuideAlways })
      .then((nextPermissions) => {
        const item = nextPermissions[permissionId];
        if (isMacOSPermissionApproved(item.status) && !openGuideAlways) {
          toast.success(t("permissions.requestSuccess"));
          return;
        }
        toast.info(
          t("permissions.guideOpened", {
            permission: t(`permissions.items.${permissionId}.title`),
          }),
        );
      })
      .catch((error) => {
        toast.error(
          t("permissions.requestError", { error: toErrorMessage(error) }),
        );
      });
  };

  const handleClearHistory = async () => {
    const confirmed = window.confirm(t("history.clearConfirm"));
    if (!confirmed) {
      return;
    }
    try {
      await invoke("clear_transcription_history");
      setHistoryItems([]);
      setSelectedHistoryItem(null);
      toast.success(t("history.clearSuccess"));
    } catch (error) {
      toast.error(t("history.clearError", { error: toErrorMessage(error) }));
    }
  };

  const handleRetryHistoryItem = async (item: TranscriptionHistoryItem) => {
    if (historyRetryingId) {
      return;
    }
    setHistoryRetryingId(item.id);
    try {
      const updated = await invoke<TranscriptionHistoryItem>(
        "retry_transcription_history_item",
        { historyId: item.id },
      );
      setHistoryItems((prev) =>
        prev.map((value) => (value.id === updated.id ? updated : value)),
      );
      setSelectedHistoryItem((prev) =>
        prev?.id === updated.id ? updated : prev,
      );
    } catch (error) {
      toast.error(t("history.retryError", { error: toErrorMessage(error) }));
    } finally {
      setHistoryRetryingId(null);
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const result = await saveDraft();
    if (!result.ok && result.invalidSection) {
      setActiveSection(result.invalidSection);
    }
  };

  const footerLabels = useMemo(
    () => ({
      error: t("actions.saveFailed"),
      saving: t("actions.savingChanges"),
      saved: t("actions.savedChanges"),
      unsaved: t("actions.unsavedChanges"),
      upToDate: t("actions.upToDate"),
      discard: t("actions.discard"),
      saveChanges: t("actions.saveChanges"),
      savingButton: t("actions.saving"),
    }),
    [t],
  );

  const toasterTheme =
    draft?.appearance?.theme === "dark"
      ? "dark"
      : draft?.appearance?.theme === "light"
        ? "light"
        : "system";

  const titleBar = showCustomTitleBar ? (
    <TitleBar
      updateStatus={updater.status}
      onInstallUpdate={updater.installUpdate}
      onRetryUpdateCheck={updater.retryUpdateCheck}
      onDismissUpdateError={updater.dismissUpdateError}
    />
  ) : null;

  const nativeUpdateStatus = !showCustomTitleBar ? (
    <UpdateStatusControl
      className="native-update-banner"
      updateStatus={updater.status}
      onInstallUpdate={updater.installUpdate}
      onRetryUpdateCheck={updater.retryUpdateCheck}
      onDismissUpdateError={updater.dismissUpdateError}
    />
  ) : null;

  if (loading || !draft) {
    return (
      <>
        <Toaster position="top-center" expand={false} theme={toasterTheme} />
        {titleBar}
        <main
          className={cn(
            "flex h-full flex-col items-center justify-center gap-3 text-sm text-muted-foreground",
            showCustomTitleBar && "pt-10",
          )}
        >
          {nativeUpdateStatus}
          <p>{t("app.loading")}</p>
        </main>
      </>
    );
  }

  return (
    <DraftEditContext.Provider value={draftEditControls}>
      <Toaster position="top-center" expand={false} theme={toasterTheme} />
      {titleBar}
      <div
        className={cn(
          "h-full w-full overflow-hidden bg-background text-foreground",
          showCustomTitleBar && "pt-10",
        )}
      >
        <div className="mx-auto flex h-full max-w-7xl flex-col overflow-hidden md:grid md:grid-cols-[14.5rem_minmax(0,1fr)]">
          <SettingsNavigation
            groups={navGroups}
            active={activeSection}
            onNavigate={setActiveSection}
            version={appInfo?.version}
            dirty={dirty}
            mobileHeaderExtra={nativeUpdateStatus}
          />

          <form
            onSubmit={handleSubmit}
            className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden"
          >
            <div
              ref={contentScrollRef}
              className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-7 sm:px-8 lg:px-12"
            >
              {nativeUpdateStatus ? (
                <div className="mb-4 hidden justify-end md:flex">
                  {nativeUpdateStatus}
                </div>
              ) : null}

              <fieldset
                disabled={saveStatus === "saving"}
                className="min-w-0 border-0 p-0"
              >
                {activeSection === "general" ? (
                  <GeneralSettingsSection
                    draft={draft}
                    isMacOS={isMacOS}
                    isLinux={isLinux}
                    t={t}
                    updateDraft={updateDraft}
                    onImport={handleImport}
                    onExport={handleExport}
                  />
                ) : null}

                {activeSection === "shortcut" ? (
                  <ShortcutSettingsSection
                    draft={draft}
                    isCapturing={isCapturing}
                    waylandStatus={waylandStatus}
                    toggleCommand={appInfo?.toggleCommand}
                    t={t}
                    onStartCapture={() => setIsCapturing(true)}
                    updateDraft={updateDraft}
                  />
                ) : null}

                {isMacOS && activeSection === "permissions" ? (
                  <MacOSPermissionsSection
                    microphone={macOSPermissions.microphone}
                    accessibility={macOSPermissions.accessibility}
                    loading={macOSPermissionsLoading}
                    error={macOSPermissionsError}
                    t={t}
                    onRefresh={handleRefreshPermissions}
                    onRequestPermission={handleRequestPermission}
                  />
                ) : null}

                {activeSection === "recording" ? (
                  <RecordingSettingsSection
                    draft={draft}
                    devices={audioInputDevices}
                    devicesError={audioInputDevicesError}
                    devicesLoading={audioInputDevicesLoading}
                    microphonePermissionStatus={microphonePermissionStatus}
                    inputTestResult={inputTestResult}
                    inputTestActive={inputTestActive}
                    t={t}
                    onRefreshDevices={refreshDevices}
                    onTestInput={handleTestAudioInput}
                    updateDraft={updateDraft}
                  />
                ) : null}

                {activeSection === "speech" ? (
                  <SpeechSettingsSection
                    draft={draft}
                    t={t}
                    updateDraft={updateDraft}
                    sensevoiceStatus={sensevoiceStatus}
                    sensevoiceProgress={sensevoiceProgress}
                    sensevoiceLogLines={sensevoiceLogLines}
                    sensevoiceLogsExpanded={sensevoiceLogsExpanded}
                    setSensevoiceLogsExpanded={setSensevoiceLogsExpanded}
                    sensevoiceLoading={sensevoiceLoading}
                    cohereMetalSupported={cohereMetalSupported}
                    handleSenseVoicePrepare={handleSenseVoicePrepare}
                    handleSenseVoiceStart={handleSenseVoiceStart}
                    handleSenseVoiceStop={handleSenseVoiceStop}
                    handleSenseVoiceRemoveModel={handleSenseVoiceRemoveModel}
                    handleSenseVoiceConfigSave={handleSenseVoiceConfigSave}
                    refreshSenseVoiceStatus={refreshSenseVoiceStatus}
                  />
                ) : null}

                {activeSection === "text" ? (
                  <TextProcessingSettingsSection
                    draft={draft}
                    isMacOS={isMacOS}
                    accessibilityApproved={isMacOSPermissionApproved(
                      macOSPermissions.accessibility.status,
                    )}
                    t={t}
                    updateDraft={updateDraft}
                    onOpenPermissions={() => setActiveSection("permissions")}
                    onOpenTriggers={() => setActiveSection("triggers")}
                  />
                ) : null}

                {activeSection === "triggers" ? (
                  <TriggersSettingsSection
                    draft={draft}
                    isMacOS={isMacOS}
                    t={t}
                    onAddTrigger={addTrigger}
                    onUpdateTrigger={updateTrigger}
                    onMoveTrigger={moveTrigger}
                    onRemoveTrigger={removeTrigger}
                  />
                ) : null}

                {activeSection === "history" ? (
                  <HistorySettingsSection
                    draft={draft}
                    loading={historyLoading}
                    items={historyItems}
                    t={t}
                    updateDraft={updateDraft}
                    onSelectItem={setSelectedHistoryItem}
                    onClearHistory={handleClearHistory}
                  />
                ) : null}

                {activeSection === "about" ? (
                  <AboutSettingsSection appInfo={appInfo} t={t} />
                ) : null}
              </fieldset>
            </div>

            <SettingsFooter
              dirty={dirty}
              status={saveStatus}
              errorMessage={saveError}
              reset={discardDraft}
              labels={footerLabels}
              className="shrink-0"
            />
          </form>
        </div>
      </div>

      <HistoryDetailDialog
        item={selectedHistoryItem}
        isRetrying={Boolean(
          selectedHistoryItem && historyRetryingId === selectedHistoryItem.id,
        )}
        onClose={() => setSelectedHistoryItem(null)}
        onRetry={handleRetryHistoryItem}
      />
    </DraftEditContext.Provider>
  );
}

export default App;
