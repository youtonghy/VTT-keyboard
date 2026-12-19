export type TriggerMatchMode = "keyword" | "auto";

export interface TriggerMatch {
  triggerId: string;
  triggerTitle: string;
  keyword: string;
  matchedValue: string;
  mode: TriggerMatchMode;
}

export type TranscriptionHistoryStatus = "success" | "failed";
export type ProcessingFailureStage = "setup" | "transcription" | "trigger" | "output";

export interface TranscriptionAlignment {
  tokens: string[];
  timestampsMs: number[];
  durationsMs?: number[];
}

export interface ContextUsageSummary {
  appName: string;
  maxDepthLevel: string;
  charCount: number;
  applied: boolean;
}

export interface TranscriptionHistoryItem {
  id: string;
  timestampMs: number;
  status: TranscriptionHistoryStatus;
  transcriptionText: string;
  finalText: string;
  modelGroup: string;
  transcriptionElapsedMs: number;
  recordingDurationMs: number;
  triggered: boolean;
  triggeredByKeyword: boolean;
  triggerMatches: TriggerMatch[];
  contextSummary?: ContextUsageSummary;
  alignment?: TranscriptionAlignment;
  failureStage?: ProcessingFailureStage;
  errorMessage?: string;
}
