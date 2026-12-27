import type { Settings, TriggerCard } from "../types/settings";
import { isTriggerUsingContext } from "./smartContext";

export type SettingsSectionId =
  | "general"
  | "shortcut"
  | "permissions"
  | "recording"
  | "speech"
  | "text"
  | "triggers"
  | "history"
  | "about";

export type SettingsNavGroupId = "app" | "capture" | "processing" | "system";

export interface SettingsNavItemSpec {
  id: SettingsSectionId;
  labelKey: string;
}

export interface SettingsNavGroupSpec {
  id: SettingsNavGroupId;
  titleKey: string;
  items: SettingsNavItemSpec[];
}

export function buildSettingsNavGroups(isMacOS: boolean): SettingsNavGroupSpec[] {
  const appItems: SettingsNavItemSpec[] = [
    { id: "general", labelKey: "nav.general" },
    { id: "shortcut", labelKey: "nav.shortcut" },
  ];

  if (isMacOS) {
    appItems.push({ id: "permissions", labelKey: "nav.permissions" });
  }

  return [
    {
      id: "app",
      titleKey: "nav.groups.app",
      items: appItems,
    },
    {
      id: "capture",
      titleKey: "nav.groups.capture",
      items: [
        { id: "recording", labelKey: "nav.recording" },
        { id: "speech", labelKey: "nav.speech" },
      ],
    },
    {
      id: "processing",
      titleKey: "nav.groups.processing",
      items: [
        { id: "text", labelKey: "nav.text" },
        { id: "triggers", labelKey: "nav.triggers" },
      ],
    },
    {
      id: "system",
      titleKey: "nav.groups.system",
      items: [
        { id: "history", labelKey: "nav.history" },
        { id: "about", labelKey: "nav.about" },
      ],
    },
  ];
}

export function resolveVisibleSection(
  section: SettingsSectionId,
  isMacOS: boolean,
): SettingsSectionId {
  if (!isMacOS && section === "permissions") {
    return "general";
  }
  return section;
}

export function areSettingsEqual(
  left: Settings | null,
  right: Settings | null,
): boolean {
  if (left === right) {
    return true;
  }
  if (!left || !right) {
    return false;
  }
  return JSON.stringify(left) === JSON.stringify(right);
}

export type TriggerValidationError =
  | { kind: "variables"; title: string }
  | { kind: "keyword"; title: string }
  | { kind: "keywordPlaceholder"; title: string };

export function validateTriggerCards(
  triggers: readonly TriggerCard[],
): TriggerValidationError | null {
  const invalidRange = triggers.find((card) =>
    card.variables.every((value) => value.trim().length === 0),
  );
  if (invalidRange) {
    return { kind: "variables", title: invalidRange.title };
  }
  const invalidKeyword = triggers.find(
    (card) => card.keyword.trim().length === 0,
  );
  if (invalidKeyword) {
    return { kind: "keyword", title: invalidKeyword.title };
  }
  const invalidKeywordPlaceholder = triggers.find((card) => {
    const count = card.keyword.split("{value}").length - 1;
    return count > 1;
  });
  if (invalidKeywordPlaceholder) {
    return {
      kind: "keywordPlaceholder",
      title: invalidKeywordPlaceholder.title,
    };
  }
  return null;
}

export interface TriggerSummaryMeta {
  enabled: boolean;
  autoApply: boolean;
  useContext: boolean;
  keyword: string;
  variableCount: number;
}

export function describeTriggerCard(
  card: TriggerCard,
  isMacOS: boolean,
): TriggerSummaryMeta {
  return {
    enabled: card.enabled,
    autoApply: card.autoApply,
    useContext: isMacOS && isTriggerUsingContext(card),
    keyword: card.keyword.trim(),
    variableCount: card.variables.filter((v) => v.trim().length > 0).length,
  };
}
