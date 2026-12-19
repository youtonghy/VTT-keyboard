export interface CapturedContextPreview {
  supported: boolean;
  permissionGranted: boolean;
  skippedReason?: string | null;
  appName: string;
  bundleId: string;
  pid: number;
  windowTitle: string;
  documentUrl: string;
  focusedRole: string;
  focusedSubrole: string;
  focusedLabel: string;
  focusedPlaceholder: string;
  selectedText: string;
  textBeforeCursor: string;
  textAfterCursor: string;
  nearbyTexts: string[];
  mainContentTexts: string[];
  maxDepthLevel: string;
  elapsedMs: number;
  visitedNodes: number;
  timedOut: boolean;
  manualAccessibilityEnabled: boolean;
}
