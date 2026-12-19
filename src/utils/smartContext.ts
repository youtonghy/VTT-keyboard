import type { CapturedContextPreview } from "../types/context";
import type { Settings, TriggerCard } from "../types/settings";

export const POLISH_TRIGGER_ID = "polish";

export function isTriggerUsingContext(card: TriggerCard): boolean {
  if (typeof card.useContext === "boolean") {
    return card.useContext;
  }
  return card.id === POLISH_TRIGGER_ID;
}

export function findPolishTrigger(triggers: TriggerCard[]): TriggerCard | undefined {
  return triggers.find((card) => card.id === POLISH_TRIGGER_ID);
}

export interface SmartContextBindingSummary {
  polishCard?: TriggerCard;
  polishBound: boolean;
  polishEnabled: boolean;
  polishAutoApply: boolean;
  boundCards: TriggerCard[];
}

export function getSmartContextBindingSummary(
  triggers: Settings["triggers"],
): SmartContextBindingSummary {
  const polishCard = findPolishTrigger(triggers);
  const boundCards = triggers.filter(
    (card) => card.enabled && isTriggerUsingContext(card),
  );
  return {
    polishCard,
    polishBound: polishCard ? isTriggerUsingContext(polishCard) : false,
    polishEnabled: Boolean(polishCard?.enabled),
    polishAutoApply: Boolean(polishCard?.enabled && polishCard?.autoApply),
    boundCards,
  };
}

export function countPreviewChars(preview: CapturedContextPreview): number {
  const sumText = (value: string) => Array.from(value || "").length;
  return (
    sumText(preview.appName) +
    sumText(preview.windowTitle) +
    sumText(preview.documentUrl) +
    sumText(preview.focusedLabel) +
    sumText(preview.focusedPlaceholder) +
    sumText(preview.selectedText) +
    sumText(preview.textBeforeCursor) +
    sumText(preview.textAfterCursor) +
    preview.nearbyTexts.reduce((acc, item) => acc + sumText(item), 0) +
    preview.mainContentTexts.reduce((acc, item) => acc + sumText(item), 0)
  );
}
