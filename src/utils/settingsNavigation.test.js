import { describe, expect, it } from "bun:test";
import {
  areSettingsEqual,
  buildSettingsNavGroups,
  describeTriggerCard,
  resolveVisibleSection,
  validateTriggerCards,
} from "./settingsNavigation.ts";

describe("settingsNavigation utils", () => {
  it("includes macOS permissions item only on macOS", () => {
    const macGroups = buildSettingsNavGroups(true);
    const winGroups = buildSettingsNavGroups(false);

    const macIds = macGroups.flatMap((group) => group.items.map((item) => item.id));
    const winIds = winGroups.flatMap((group) => group.items.map((item) => item.id));

    expect(macIds).toContain("permissions");
    expect(winIds).not.toContain("permissions");
    expect(macGroups.map((g) => g.id)).toEqual(["app", "capture", "processing", "system"]);
  });

  it("falls back to general when permissions section is active on non-macOS", () => {
    expect(resolveVisibleSection("permissions", false)).toBe("general");
    expect(resolveVisibleSection("permissions", true)).toBe("permissions");
    expect(resolveVisibleSection("speech", false)).toBe("speech");
  });

  it("compares settings objects reliably for dirty tracking", () => {
    const base = {
      provider: "openai",
      shortcut: { key: "Alt+Space" },
    };
    const clone = {
      provider: "openai",
      shortcut: { key: "Alt+Space" },
    };
    const changed = {
      provider: "sensevoice",
      shortcut: { key: "Alt+Space" },
    };

    expect(areSettingsEqual(null, null)).toBe(true);
    expect(areSettingsEqual(base, null)).toBe(false);
    expect(areSettingsEqual(base, clone)).toBe(true);
    expect(areSettingsEqual(base, changed)).toBe(false);
  });

  it("validates trigger card variables, keyword, and placeholder count", () => {
    expect(
      validateTriggerCards([
        {
          id: "1",
          title: "Translate",
          enabled: true,
          autoApply: false,
          locked: false,
          keyword: "翻译成{value}",
          promptTemplate: "Translate to {value}",
          variables: ["英文", "日文"],
        },
      ]),
    ).toBeNull();

    expect(
      validateTriggerCards([
        {
          id: "2",
          title: "Empty vars",
          enabled: true,
          autoApply: false,
          locked: false,
          keyword: "test",
          promptTemplate: "p",
          variables: ["   "],
        },
      ]),
    ).toEqual({ kind: "variables", title: "Empty vars" });

    expect(
      validateTriggerCards([
        {
          id: "3",
          title: "Empty keyword",
          enabled: true,
          autoApply: false,
          locked: false,
          keyword: " ",
          promptTemplate: "p",
          variables: ["en"],
        },
      ]),
    ).toEqual({ kind: "keyword", title: "Empty keyword" });

    expect(
      validateTriggerCards([
        {
          id: "4",
          title: "Two placeholders",
          enabled: true,
          autoApply: false,
          locked: false,
          keyword: "{value} to {value}",
          promptTemplate: "p",
          variables: ["en"],
        },
      ]),
    ).toEqual({ kind: "keywordPlaceholder", title: "Two placeholders" });
  });

  it("describes trigger summary metadata with platform-aware context flag", () => {
    const polish = {
      id: "polish",
      title: "Polish",
      enabled: true,
      autoApply: true,
      locked: true,
      keyword: " polish ",
      promptTemplate: "Polish {value}",
      variables: ["中文", "", "English"],
    };

    expect(describeTriggerCard(polish, true)).toEqual({
      enabled: true,
      autoApply: true,
      useContext: true,
      keyword: "polish",
      variableCount: 2,
    });

    expect(describeTriggerCard(polish, false)).toEqual({
      enabled: true,
      autoApply: true,
      useContext: false,
      keyword: "polish",
      variableCount: 2,
    });
  });
});
