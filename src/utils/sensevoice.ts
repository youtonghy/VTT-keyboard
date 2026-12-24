import type { CohereTranscriptMode } from "../types/settings";

/** 模型系列 key；同时是各系列默认规模的持久化 key（与后端一致） */
export const LOCAL_MODEL_SENSEVOICE = "sherpa-onnx-sensevoice";
export const LOCAL_MODEL_PARAFORMER = "sherpa-onnx-paraformer";
export const LOCAL_MODEL_FIRERED = "sherpa-onnx-firered";
export const LOCAL_MODEL_FUNASR_NANO = "sherpa-onnx-funasr-nano";
export const LOCAL_MODEL_PARAKEET = "sherpa-onnx-parakeet";
export const LOCAL_MODEL_MOONSHINE = "sherpa-onnx-moonshine";
export const LOCAL_MODEL_NEMOTRON = "sherpa-onnx-nemotron";
export const LOCAL_MODEL_COHERE = "sherpa-onnx-cohere-transcribe";
export const LOCAL_MODEL_COHERE_METAL_NANO = "cohere-metal-nano-q8";
export const LOCAL_MODEL_COHERE_METAL_2B = "cohere-metal-2b-q4";

export interface LocalModelSpec {
  /** 持久化在设置里的模型 key（与后端一致，每个规模一个） */
  key: string;
  /** 所属模型系列（系列默认规模的 key） */
  family: string;
  /** 展示名（历史记录 modelGroup 同源） */
  displayName: string;
  /** 模型包解压目录名，同时作为 settings.modelId */
  modelId: string;
  /** i18n 规模下拉选项文案 key */
  sizeLabelKey: string;
  /** 支持的语言选项；空数组 = 模型不接受语言参数（UI 隐藏语言下拉） */
  supportedLanguages: string[];
  /** 是否需要 Apple Silicon macOS 26+ Metal GPU 引擎 */
  requiresMetalGpu?: boolean;
}

export interface LocalModelFamily {
  key: string;
  /** i18n 系列下拉选项文案 key */
  labelKey: string;
}

const SENSEVOICE_LANGUAGES = ["auto", "zh", "en", "ja", "ko", "yue"];
const FUNASR_NANO_LANGUAGES = ["auto", "zh", "en", "ja"];
const COHERE_LANGUAGES = [
  "auto",
  "zh",
  "en",
  "ja",
  "ko",
  "ar",
  "de",
  "el",
  "es",
  "fr",
  "it",
  "nl",
  "pl",
  "pt",
  "vi",
];

export const LOCAL_MODEL_FAMILIES: readonly LocalModelFamily[] = [
  { key: LOCAL_MODEL_SENSEVOICE, labelKey: "sensevoice.localModelSenseVoice" },
  { key: LOCAL_MODEL_PARAFORMER, labelKey: "sensevoice.localModelParaformer" },
  { key: LOCAL_MODEL_FIRERED, labelKey: "sensevoice.localModelFireRed" },
  { key: LOCAL_MODEL_FUNASR_NANO, labelKey: "sensevoice.localModelFunasrNano" },
  { key: LOCAL_MODEL_PARAKEET, labelKey: "sensevoice.localModelParakeet" },
  { key: LOCAL_MODEL_MOONSHINE, labelKey: "sensevoice.localModelMoonshine" },
  { key: LOCAL_MODEL_NEMOTRON, labelKey: "sensevoice.localModelNemotron" },
  { key: LOCAL_MODEL_COHERE, labelKey: "sensevoice.localModelCohere" },
];

/** 全部可选的本地模型（同系列按规模从小到大） */
export const LOCAL_MODELS: readonly LocalModelSpec[] = [
  {
    key: LOCAL_MODEL_SENSEVOICE,
    family: LOCAL_MODEL_SENSEVOICE,
    displayName: "SenseVoice-Small",
    modelId: "sherpa-onnx-sense-voice-zh-en-ja-ko-yue-int8-2024-07-17",
    sizeLabelKey: "sensevoice.modelSize.senseVoiceInt8",
    supportedLanguages: SENSEVOICE_LANGUAGES,
  },
  {
    key: "sherpa-onnx-sensevoice-fp32",
    family: LOCAL_MODEL_SENSEVOICE,
    displayName: "SenseVoice-Small-FP32",
    modelId: "sherpa-onnx-sense-voice-zh-en-ja-ko-yue-2024-07-17",
    sizeLabelKey: "sensevoice.modelSize.senseVoiceFp32",
    supportedLanguages: SENSEVOICE_LANGUAGES,
  },
  {
    key: LOCAL_MODEL_PARAFORMER,
    family: LOCAL_MODEL_PARAFORMER,
    displayName: "Paraformer-zh-small",
    modelId: "sherpa-onnx-paraformer-zh-small-2024-03-09",
    sizeLabelKey: "sensevoice.modelSize.paraformerSmall",
    supportedLanguages: [],
  },
  {
    key: "sherpa-onnx-paraformer-large-int8",
    family: LOCAL_MODEL_PARAFORMER,
    displayName: "Paraformer-zh-large-int8",
    modelId: "sherpa-onnx-paraformer-zh-int8-2025-10-07",
    sizeLabelKey: "sensevoice.modelSize.paraformerLargeInt8",
    supportedLanguages: [],
  },
  {
    key: "sherpa-onnx-paraformer-large",
    family: LOCAL_MODEL_PARAFORMER,
    displayName: "Paraformer-zh-large",
    modelId: "sherpa-onnx-paraformer-zh-2025-10-07",
    sizeLabelKey: "sensevoice.modelSize.paraformerLarge",
    supportedLanguages: [],
  },
  {
    key: LOCAL_MODEL_FIRERED,
    family: LOCAL_MODEL_FIRERED,
    displayName: "FireRedASR2-CTC",
    modelId: "sherpa-onnx-fire-red-asr2-ctc-zh_en-int8-2026-02-25",
    sizeLabelKey: "sensevoice.modelSize.fireRedCtc",
    supportedLanguages: [],
  },
  {
    key: "sherpa-onnx-firered-large",
    family: LOCAL_MODEL_FIRERED,
    displayName: "FireRedASR-Large",
    modelId: "sherpa-onnx-fire-red-asr-large-zh_en-2025-02-16",
    sizeLabelKey: "sensevoice.modelSize.fireRedLarge",
    supportedLanguages: [],
  },
  {
    key: LOCAL_MODEL_FUNASR_NANO,
    family: LOCAL_MODEL_FUNASR_NANO,
    displayName: "Fun-ASR-Nano",
    modelId: "sherpa-onnx-funasr-nano-int8-2025-12-30",
    sizeLabelKey: "sensevoice.modelSize.funasrNanoInt8",
    supportedLanguages: FUNASR_NANO_LANGUAGES,
  },
  {
    key: "sherpa-onnx-funasr-nano-fp32",
    family: LOCAL_MODEL_FUNASR_NANO,
    displayName: "Fun-ASR-Nano-FP32",
    modelId: "sherpa-onnx-funasr-nano-2025-12-30",
    sizeLabelKey: "sensevoice.modelSize.funasrNanoFp32",
    supportedLanguages: FUNASR_NANO_LANGUAGES,
  },
  {
    key: LOCAL_MODEL_PARAKEET,
    family: LOCAL_MODEL_PARAKEET,
    displayName: "Parakeet-TDT-0.6B-v3",
    modelId: "sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8",
    sizeLabelKey: "sensevoice.modelSize.parakeetV3",
    supportedLanguages: [],
  },
  {
    key: LOCAL_MODEL_MOONSHINE,
    family: LOCAL_MODEL_MOONSHINE,
    displayName: "Moonshine-tiny-en",
    modelId: "sherpa-onnx-moonshine-tiny-en-quantized-2026-02-27",
    sizeLabelKey: "sensevoice.modelSize.moonshineTiny",
    supportedLanguages: [],
  },
  {
    key: "sherpa-onnx-moonshine-base",
    family: LOCAL_MODEL_MOONSHINE,
    displayName: "Moonshine-base-en",
    modelId: "sherpa-onnx-moonshine-base-en-quantized-2026-02-27",
    sizeLabelKey: "sensevoice.modelSize.moonshineBase",
    supportedLanguages: [],
  },
  {
    key: LOCAL_MODEL_NEMOTRON,
    family: LOCAL_MODEL_NEMOTRON,
    displayName: "Nemotron-Streaming-EN-0.6B",
    modelId: "sherpa-onnx-nemotron-speech-streaming-en-0.6b-560ms-int8-2026-04-25",
    sizeLabelKey: "sensevoice.modelSize.nemotronEn",
    supportedLanguages: [],
  },
  {
    key: "sherpa-onnx-nemotron-multilingual",
    family: LOCAL_MODEL_NEMOTRON,
    displayName: "Nemotron-3.5-Streaming-0.6B",
    modelId: "sherpa-onnx-nemotron-3.5-asr-streaming-0.6b-560ms-int8-2026-06-11",
    sizeLabelKey: "sensevoice.modelSize.nemotronMultilingual",
    supportedLanguages: [],
  },
  {
    key: LOCAL_MODEL_COHERE,
    family: LOCAL_MODEL_COHERE,
    displayName: "Cohere-Transcribe-2.0-Nano-int8",
    modelId: "sherpa-onnx-cohere-transcribe-2.0-nano-int8",
    sizeLabelKey: "sensevoice.modelSize.cohereNanoInt8",
    supportedLanguages: COHERE_LANGUAGES,
  },
  {
    key: "sherpa-onnx-cohere-transcribe-fp32",
    family: LOCAL_MODEL_COHERE,
    displayName: "Cohere-Transcribe-2.0-Nano",
    modelId: "sherpa-onnx-cohere-transcribe-2.0-nano",
    sizeLabelKey: "sensevoice.modelSize.cohereNanoFp32",
    supportedLanguages: COHERE_LANGUAGES,
  },
  {
    key: LOCAL_MODEL_COHERE_METAL_NANO,
    family: LOCAL_MODEL_COHERE,
    displayName: "Cohere-Transcribe-2.0-Nano-Metal",
    modelId: "cohere-transcribe-2.0-nano-q8",
    sizeLabelKey: "sensevoice.modelSize.cohereMetalNano",
    supportedLanguages: COHERE_LANGUAGES,
    requiresMetalGpu: true,
  },
  {
    key: LOCAL_MODEL_COHERE_METAL_2B,
    family: LOCAL_MODEL_COHERE,
    displayName: "Cohere-Transcribe-2.0-Metal",
    modelId: "cohere-transcribe-2.0-q4b16",
    sizeLabelKey: "sensevoice.modelSize.cohereMetal2B",
    supportedLanguages: COHERE_LANGUAGES,
    requiresMetalGpu: true,
  },
];

const DEFAULT_MODEL = LOCAL_MODELS[0];

export const LANGUAGE_OPTIONS = [
  { value: "auto", labelKey: "sensevoice.languageAuto" },
  { value: "zh", labelKey: "sensevoice.languageZh" },
  { value: "en", labelKey: "sensevoice.languageEn" },
  { value: "ja", labelKey: "sensevoice.languageJa" },
  { value: "ko", labelKey: "sensevoice.languageKo" },
  { value: "yue", labelKey: "sensevoice.languageYue" },
  { value: "ar", labelKey: "sensevoice.languageAr" },
  { value: "de", labelKey: "sensevoice.languageDe" },
  { value: "el", labelKey: "sensevoice.languageEl" },
  { value: "es", labelKey: "sensevoice.languageEs" },
  { value: "fr", labelKey: "sensevoice.languageFr" },
  { value: "it", labelKey: "sensevoice.languageIt" },
  { value: "nl", labelKey: "sensevoice.languageNl" },
  { value: "pl", labelKey: "sensevoice.languagePl" },
  { value: "pt", labelKey: "sensevoice.languagePt" },
  { value: "vi", labelKey: "sensevoice.languageVi" },
] as const;

export const TRANSCRIPT_MODE_OPTIONS = [
  { value: "clean", labelKey: "sensevoice.transcriptModeClean" },
  { value: "verbatim", labelKey: "sensevoice.transcriptModeVerbatim" },
] as const;

/** 是否为流式模型（录音时在状态浮窗实时显示文字） */
export const isStreamingLocalModel = (value: string | undefined): boolean =>
  specForLocalModel(value).family === LOCAL_MODEL_NEMOTRON;

/** 是否支持 transcript_mode（clean / verbatim） */
export const supportsTranscriptMode = (value: string | undefined): boolean =>
  specForLocalModel(value).family === LOCAL_MODEL_COHERE;

/** 是否使用 macOS Apple Silicon Metal GPU 引擎 */
export const isMetalGpuLocalModel = (value: string | undefined): boolean =>
  Boolean(specForLocalModel(value).requiresMetalGpu);

export const normalizeSenseVoiceTranscriptMode = (
  mode: string | undefined
): CohereTranscriptMode =>
  mode?.trim().toLowerCase() === "verbatim" ? "verbatim" : "clean";

export const specForLocalModel = (value: string | undefined): LocalModelSpec =>
  LOCAL_MODELS.find((spec) => spec.key === value) ?? DEFAULT_MODEL;

export const normalizeLocalModel = (value: string | undefined) =>
  specForLocalModel(value).key;

/** 指定系列下的全部规模；Metal GPU 选项仅在受支持平台上展示且排在前面 */
export const modelSizesFor = (
  family: string,
  options?: { cohereMetalSupported?: boolean }
) => {
  const cohereMetalSupported = Boolean(options?.cohereMetalSupported);
  const items = LOCAL_MODELS.filter(
    (spec) => spec.family === family && (!spec.requiresMetalGpu || cohereMetalSupported)
  );
  if (!cohereMetalSupported) {
    return items;
  }
  return [
    ...items.filter((spec) => spec.requiresMetalGpu),
    ...items.filter((spec) => !spec.requiresMetalGpu),
  ];
};

/** 切换模型系列时选中的默认规模（在支持 Metal GPU 的设备上 Cohere 优先选 Nano Metal） */
export const defaultModelKeyForFamily = (
  family: string,
  options?: { cohereMetalSupported?: boolean }
) => modelSizesFor(family, options)[0]?.key ?? normalizeLocalModel(family);

export const getDefaultModelId = (localModel: string | undefined) =>
  specForLocalModel(localModel).modelId;

/** 当前模型支持的语言选项；空列表表示模型不接受语言参数 */
export const languageOptionsFor = (localModel: string | undefined) =>
  specForLocalModel(localModel).supportedLanguages;

export const normalizeSenseVoiceLanguage = (
  language: string | undefined,
  localModel?: string | undefined
) => {
  const supported = languageOptionsFor(localModel);
  const trimmed = language?.trim();
  if (supported.length > 0 && trimmed && supported.includes(trimmed)) {
    return trimmed;
  }
  return "auto";
};

export const formatBytes = (value: number | undefined) => {
  if (value === undefined || !Number.isFinite(value) || value < 0) {
    return "";
  }
  if (value < 1024) {
    return `${value} B`;
  }
  const units = ["KB", "MB", "GB", "TB"];
  let next = value / 1024;
  let index = 0;
  while (next >= 1024 && index < units.length - 1) {
    next /= 1024;
    index += 1;
  }
  return `${next.toFixed(next >= 100 ? 0 : next >= 10 ? 1 : 2)} ${units[index]}`;
};
