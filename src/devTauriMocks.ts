import type { TranscriptionHistoryItem } from "./types/history";
import type { Settings } from "./types/settings";
import type { UpdateStatusPayload } from "./types/updater";
import { LOCAL_MODEL_SENSEVOICE, getDefaultModelId } from "./utils/sensevoice";

declare global {
  interface Window {
    __TAURI_INTERNALS__?: {
      invoke?: unknown;
      metadata?: unknown;
    };
  }
}

const createDefaultSettings = (): Settings => ({
  shortcut: { key: "CommandOrControl+Shift+Space" },
  recording: { segmentSeconds: 60, inputDeviceName: "" },
  provider: "openai",
  privacy: { enabled: false },
  openai: {
    apiBase: "https://api.openai.com/v1",
    apiKey: "",
    speechToText: {
      model: "gpt-4o-transcribe",
      language: "",
      prompt: "",
      responseFormat: "json",
      temperature: 0,
      timestampGranularities: [],
      chunkingStrategy: "auto",
      include: [],
      stream: false,
      knownSpeakerNames: [],
      knownSpeakerReferences: [],
    },
  },
  textProcessing: {
    provider: "openai",
    openai: {
      apiBase: "https://api.openai.com/v1",
      apiKey: "",
      model: "gpt-4o-mini",
      temperature: 0.6,
      maxOutputTokens: 800,
      topP: 1,
      instructions: "",
      thinking: "default",
    },
    anthropic: {
      apiBase: "https://api.anthropic.com/v1",
      apiKey: "",
      model: "claude-sonnet-4-5",
      temperature: 0.6,
      maxOutputTokens: 800,
      topP: 1,
      instructions: "",
      thinking: "default",
    },
    smartContext: {
      enabled: false,
      captureMode: "balanced",
      maxContextChars: 1800,
      excludedApps: [],
      customInstructions: "",
    },
  },
  volcengine: {
    appId: "",
    accessToken: "",
    useStreaming: false,
    useFast: false,
    language: "zh-CN",
  },
  sensevoice: {
    enabled: false,
    installed: true,
    localModel: LOCAL_MODEL_SENSEVOICE,
    modelId: getDefaultModelId(LOCAL_MODEL_SENSEVOICE),
    language: "auto",
    transcriptMode: "clean",
    downloadState: "ready",
    lastError: "",
  },
  aliyun: {
    region: "beijing",
    apiKeys: { beijing: "", singapore: "" },
    asr: { vocabularyId: "" },
    paraformer: { languageHints: [], vocabularyId: "" },
  },
  triggers: [
    {
      id: "translate",
      title: "Translate",
      enabled: true,
      autoApply: false,
      locked: true,
      keyword: "translate",
      promptTemplate: "Translate the following content to {value}.",
      variables: ["English"],
      useContext: false,
    },
    {
      id: "polish",
      title: "Polish",
      enabled: true,
      autoApply: false,
      locked: true,
      keyword: "polish",
      promptTemplate: "Polish the following content into {value}.",
      variables: ["spoken style"],
      useContext: true,
    },
  ],
  output: { removeNewlines: false, pasteShortcut: "ctrlV" },
  appearance: { theme: "system" },
  startup: {
    launchOnBoot: false,
    hideDockIcon: false,
    autoCheckUpdates: true,
  },
  history: { enabled: true },
});

const createHistoryItems = (): TranscriptionHistoryItem[] => [
  {
    id: "history-1",
    timestampMs: Date.now() - 1000 * 60 * 5,
    status: "success",
    transcriptionText: "这是一个用于验证历史记录列表在窄屏下换行和时间戳对齐的示例。",
    finalText: "This is a translated sample used to verify the history detail view.",
    modelGroup: "OpenAI",
    transcriptionElapsedMs: 1280,
    recordingDurationMs: 6200,
    triggered: true,
    triggeredByKeyword: true,
    triggerMatches: [
      {
        triggerId: "translate",
        triggerTitle: "Translate",
        keyword: "translate",
        matchedValue: "English",
        mode: "keyword",
      },
    ],
  },
  {
    id: "history-2",
    timestampMs: Date.now() - 1000 * 60 * 35,
    status: "failed",
    transcriptionText: "",
    finalText: "",
    modelGroup: "SenseVoice",
    transcriptionElapsedMs: 400,
    recordingDurationMs: 1800,
    triggered: false,
    triggeredByKeyword: false,
    triggerMatches: [],
    failureStage: "transcription",
    errorMessage: "Mocked network timeout for layout verification.",
  },
];

const clone = <T,>(value: T): T =>
  typeof structuredClone === "function"
    ? structuredClone(value)
    : JSON.parse(JSON.stringify(value));

let mockSettings = createDefaultSettings();
let mockHistoryItems = createHistoryItems();
let mockAutostartEnabled = false;
let mockSenseVoiceRuntimeState: "stopped" | "running" | "starting" = "stopped";
let mockMacOSPermissions = {
  supported: true,
  microphone: {
    id: "microphone",
    status: "authorized",
    required: true,
  },
  accessibility: {
    id: "accessibility",
    status: "denied",
    required: true,
  },
};

const getSenseVoiceStatus = () => ({
  installed: mockSettings.sensevoice.installed,
  enabled: mockSettings.sensevoice.enabled,
  running: mockSenseVoiceRuntimeState === "running",
  runtimeState: mockSenseVoiceRuntimeState,
  localModel: mockSettings.sensevoice.localModel,
  modelId: mockSettings.sensevoice.modelId,
  language: mockSettings.sensevoice.language,
  transcriptMode: mockSettings.sensevoice.transcriptMode,
  downloadState: mockSettings.sensevoice.downloadState,
  lastError: mockSettings.sensevoice.lastError,
});

const updateStatus: UpdateStatusPayload = {
  status: "idle",
  currentVersion: "0.0.0-dev",
  latestVersion: null,
  notes: null,
  pubDate: null,
  downloadedBytes: null,
  totalBytes: null,
  error: null,
};

export async function setupDevTauriMocks() {
  if (!import.meta.env.DEV || typeof window === "undefined") {
    return;
  }

  if (typeof window.__TAURI_INTERNALS__?.invoke === "function") {
    return;
  }

  const { mockIPC, mockWindows } = await import("@tauri-apps/api/mocks");

  mockWindows("main");
  mockIPC(
    (cmd, payload) => {
      switch (cmd) {
        case "get_settings":
          return clone(mockSettings);
        case "update_settings":
          mockSettings = clone((payload as { settings?: Settings } | undefined)?.settings ?? mockSettings);
          return clone(mockSettings);
        case "import_settings":
          return clone(mockSettings);
        case "export_settings":
        case "set_tray_menu":
        case "start_recording":
        case "stop_recording":
        case "abort_recording":
        case "install_downloaded_update":
        case "retry_update_check":
        case "dismiss_update_error":
          return null;
        case "get_app_info":
          return {
            buildDate: "dev-browser",
            platform: "macos",
            arch: "aarch64",
            toggleCommand: "vtt-keyboard --toggle-recording",
          };
        case "list_text_models":
          return [
            "gpt-4o",
            "gpt-4o-mini",
            "gpt-4.1",
            "claude-sonnet-4-5",
          ];
        case "capture_context_preview":
          return {
            supported: true,
            permissionGranted: true,
            skippedReason: null,
            appName: "Notes",
            bundleId: "com.apple.Notes",
            pid: 4242,
            windowTitle: "Sprint Release Checklist",
            documentUrl: "",
            focusedRole: "AXTextArea",
            focusedSubrole: "",
            focusedLabel: "Note Body",
            focusedPlaceholder: "",
            selectedText: "",
            textBeforeCursor: "本周需要确认 AXUIElement 上下文匹配在 ",
            textAfterCursor: "",
            nearbyTexts: ["待办：测试 Safari、Cursor、Telegram 的焦点采集"],
            mainContentTexts: ["发布计划：macOS 辅助功能智能上下文模式"],
            maxDepthLevel: "L4",
            elapsedMs: 26,
            visitedNodes: 42,
            timedOut: false,
            manualAccessibilityEnabled: false,
          };
        case "list_audio_input_devices":
          return [
            { name: "MacBook Pro Microphone", isDefault: true },
            { name: "USB Audio Interface", isDefault: false },
          ];
        case "get_microphone_permission_status":
        case "request_microphone_permission":
          return {
            status: "authorized",
            supported: true,
          };
        case "get_macos_permission_status":
          return clone(mockMacOSPermissions);
        case "dismiss_macos_permission_guide":
          return null;
        case "request_macos_permission": {
          const permissionId = (payload as { permissionId?: string } | undefined)?.permissionId;
          if (permissionId === "microphone") {
            mockMacOSPermissions = {
              ...mockMacOSPermissions,
              microphone: {
                ...mockMacOSPermissions.microphone,
                status: "authorized",
              },
            };
          }
          if (permissionId === "accessibility") {
            mockMacOSPermissions = {
              ...mockMacOSPermissions,
              accessibility: {
                ...mockMacOSPermissions.accessibility,
                status: "approved",
              },
            };
          }
          return clone(mockMacOSPermissions);
        }
        case "test_audio_input_device":
          return {
            peakLevel: 0.2 + Math.random() * 0.55,
            averageLevel: 0.08 + Math.random() * 0.18,
            sampleCount: 24000,
            sampleRate: 48000,
            channels: 1,
            isSilent: false,
          };
        case "plugin:app|name":
          return "VTT Keyboard";
        case "plugin:app|version":
          return "0.0.0-dev";
        case "plugin:app|tauri_version":
          return "2.0.0-dev";
        case "get_update_status":
          return clone(updateStatus);
        case "get_transcription_history":
          return clone(mockHistoryItems);
        case "retry_transcription_history_item": {
          const historyId = (payload as { historyId?: string } | undefined)?.historyId;
          const index = mockHistoryItems.findIndex((item) => item.id === historyId);
          if (index < 0) {
            throw new Error("History item not found");
          }
          const updated: TranscriptionHistoryItem = {
            ...mockHistoryItems[index],
            status: "success",
            transcriptionText: "Mock retry transcription result.",
            finalText: "Mock retry transcription result.",
            transcriptionElapsedMs: 920,
            triggered: false,
            triggeredByKeyword: false,
            triggerMatches: [],
            failureStage: undefined,
            errorMessage: undefined,
          };
          mockHistoryItems = mockHistoryItems.map((item) =>
            item.id === updated.id ? updated : item
          );
          return clone(updated);
        }
        case "clear_transcription_history":
          mockHistoryItems = [];
          return null;
        case "get_sensevoice_status":
          return getSenseVoiceStatus();
        case "prepare_sensevoice":
          mockSettings = {
            ...mockSettings,
            sensevoice: {
              ...mockSettings.sensevoice,
              installed: true,
              enabled: true,
              downloadState: "ready",
              lastError: "",
            },
          };
          return getSenseVoiceStatus();
        case "start_sensevoice_service":
          mockSenseVoiceRuntimeState = "running";
          mockSettings = {
            ...mockSettings,
            sensevoice: {
              ...mockSettings.sensevoice,
              installed: true,
              enabled: true,
              downloadState: "ready",
              lastError: "",
            },
          };
          return getSenseVoiceStatus();
        case "stop_sensevoice_service":
          mockSenseVoiceRuntimeState = "stopped";
          return getSenseVoiceStatus();
        case "remove_sensevoice_model":
          mockSenseVoiceRuntimeState = "stopped";
          mockSettings = {
            ...mockSettings,
            sensevoice: {
              ...mockSettings.sensevoice,
              installed: false,
              downloadState: "idle",
            },
          };
          return getSenseVoiceStatus();
        case "update_sensevoice_settings":
          mockSettings = {
            ...mockSettings,
            sensevoice: {
              ...mockSettings.sensevoice,
              ...(payload as { sensevoice?: Settings["sensevoice"] } | undefined)?.sensevoice,
            },
          };
          return null;
        case "plugin:autostart|is_enabled":
          return mockAutostartEnabled;
        case "plugin:autostart|enable":
          mockAutostartEnabled = true;
          return null;
        case "plugin:autostart|disable":
          mockAutostartEnabled = false;
          return null;
        case "get_platform_capabilities":
          return { waylandSession: false, statusOverlay: true, cohereMetal: true };
        case "register_wayland_shortcut":
          return { trigger: null };
        case "unregister_wayland_shortcut":
          return null;
        case "plugin:global-shortcut|register":
        case "plugin:global-shortcut|unregister":
        case "plugin:global-shortcut|unregister_all":
          return null;
        case "plugin:global-shortcut|is_registered":
          return true;
        case "plugin:dialog|open":
        case "plugin:dialog|save":
          return null;
        case "plugin:dialog|message":
          return null;
        case "plugin:dialog|ask":
        case "plugin:dialog|confirm":
          return false;
        case "plugin:window|get_all_windows":
          return ["main"];
        case "plugin:window|is_maximized":
        case "plugin:window|is_minimized":
        case "plugin:window|is_fullscreen":
          return false;
        case "plugin:window|is_focused":
        case "plugin:window|is_decorated":
        case "plugin:window|is_resizable":
        case "plugin:window|is_maximizable":
        case "plugin:window|is_minimizable":
        case "plugin:window|is_closable":
        case "plugin:window|is_visible":
          return true;
        case "plugin:window|scale_factor":
          return window.devicePixelRatio || 1;
        case "plugin:window|inner_size":
        case "plugin:window|outer_size":
          return { width: window.innerWidth, height: window.innerHeight };
        case "plugin:window|inner_position":
        case "plugin:window|outer_position":
        case "plugin:window|cursor_position":
          return { x: 0, y: 0 };
        default:
          if (cmd.startsWith("plugin:window|")) {
            return null;
          }
          console.warn(`[dev-tauri-mocks] Unhandled command: ${cmd}`, payload);
          return null;
      }
    },
    { shouldMockEvents: true },
  );
}
