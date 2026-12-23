export type TranscriptionProvider =
  | "openai"
  | "volcengine"
  | "sensevoice"
  | "aliyun-asr"
  | "aliyun-paraformer";

export type TextProcessingProvider = "openai" | "anthropic";

export interface Settings {
  shortcut: ShortcutSettings;
  recording: RecordingSettings;
  provider: TranscriptionProvider;
  privacy: PrivacySettings;
  openai: OpenAiSettings;
  textProcessing: TextProcessingSettings;
  volcengine: VolcengineSettings;
  sensevoice: SenseVoiceSettings;
  aliyun: AliyunSettings;
  triggers: TriggerCard[];
  output: OutputSettings;
  appearance: AppearanceSettings;
  startup: StartupSettings;
  history: HistorySettings;
}

export interface ShortcutSettings {
  key: string;
}

export interface RecordingSettings {
  segmentSeconds: number;
  inputDeviceName: string;
}

export interface PrivacySettings {
  enabled: boolean;
}

export interface OpenAiSettings {
  apiBase: string;
  apiKey: string;
  speechToText: SpeechToTextSettings;
}

export interface SpeechToTextSettings {
  model: string;
  language: string;
  prompt: string;
  responseFormat: string;
  temperature: number;
  timestampGranularities: string[];
  chunkingStrategy: string;
  include: string[];
  stream: boolean;
  knownSpeakerNames: string[];
  knownSpeakerReferences: string[];
}

export type ContextCaptureMode = "focused" | "balanced";

export interface SmartContextSettings {
  enabled: boolean;
  captureMode: ContextCaptureMode;
  maxContextChars: number;
  excludedApps: string[];
  customInstructions: string;
}

export interface TextProcessingSettings {
  provider: TextProcessingProvider;
  openai: TextSettings;
  anthropic: TextSettings;
  smartContext: SmartContextSettings;
}

export type ThinkingMode = "default" | "on" | "off";

export interface TextSettings {
  apiBase: string;
  apiKey: string;
  model: string;
  temperature: number;
  maxOutputTokens: number;
  topP: number;
  instructions: string;
  thinking: ThinkingMode;
}

export interface TriggerCard {
  id: string;
  title: string;
  enabled: boolean;
  autoApply: boolean;
  locked: boolean;
  keyword: string;
  promptTemplate: string;
  variables: string[];
  useContext?: boolean;
}

export type PasteShortcut = "ctrlV" | "ctrlShiftV" | "shiftInsert";

export interface OutputSettings {
  removeNewlines: boolean;
  /** Linux only: key combination used to paste the result. */
  pasteShortcut: PasteShortcut;
}

export interface AppearanceSettings {
  theme: string;
}

export interface StartupSettings {
  launchOnBoot: boolean;
  hideDockIcon: boolean;
  autoCheckUpdates: boolean;
}

export interface HistorySettings {
  enabled: boolean;
}

export interface VolcengineSettings {
  appId: string;
  accessToken: string;
  useStreaming: boolean;
  useFast: boolean;
  language: string;
}

export type CohereTranscriptMode = "clean" | "verbatim";

export interface SenseVoiceSettings {
  enabled: boolean;
  installed: boolean;
  localModel: string;
  modelId: string;
  language: string;
  transcriptMode: CohereTranscriptMode;
  downloadState: string;
  lastError: string;
}

export interface AliyunSettings {
  region: "beijing" | "singapore";
  apiKeys: AliyunApiKeys;
  asr: AliyunAsrSettings;
  paraformer: AliyunParaformerSettings;
}

export interface AliyunApiKeys {
  beijing: string;
  singapore: string;
}

export interface AliyunAsrSettings {
  vocabularyId: string;
}

export interface AliyunParaformerSettings {
  languageHints: string[];
  vocabularyId: string;
}
