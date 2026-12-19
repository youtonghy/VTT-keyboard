import { describe, expect, test } from "bun:test";
import {
  countPreviewChars,
  findPolishTrigger,
  getSmartContextBindingSummary,
  isTriggerUsingContext,
} from "./smartContext.ts";

const makeCard = (overrides = {}) => ({
  id: "custom",
  title: "Custom",
  enabled: true,
  autoApply: false,
  locked: false,
  keyword: "custom",
  promptTemplate: "Prompt {value}",
  variables: ["default"],
  ...overrides,
});

describe("smartContext utils", () => {
  test("defaults polish trigger to use context when useContext is omitted", () => {
    expect(isTriggerUsingContext(makeCard({ id: "polish" }))).toBe(true);
    expect(isTriggerUsingContext(makeCard({ id: "translate" }))).toBe(false);
    expect(isTriggerUsingContext(makeCard({ id: "polish", useContext: false }))).toBe(false);
    expect(isTriggerUsingContext(makeCard({ id: "custom", useContext: true }))).toBe(true);
  });

  test("summarizes polish binding and active context cards", () => {
    const triggers = [
      makeCard({ id: "translate", title: "Translate", useContext: false }),
      makeCard({ id: "polish", title: "Polish", enabled: true, autoApply: true }),
      makeCard({ id: "reply", title: "Reply", enabled: false, useContext: true }),
    ];

    const summary = getSmartContextBindingSummary(triggers);
    expect(findPolishTrigger(triggers)?.id).toBe("polish");
    expect(summary.polishBound).toBe(true);
    expect(summary.polishEnabled).toBe(true);
    expect(summary.polishAutoApply).toBe(true);
    expect(summary.boundCards.map((card) => card.id)).toEqual(["polish"]);
  });

  test("counts preview characters across all captured fields", () => {
    const count = countPreviewChars({
      supported: true,
      permissionGranted: true,
      skippedReason: null,
      appName: "Mail",
      bundleId: "com.apple.mail",
      pid: 1,
      windowTitle: "Inbox",
      documentUrl: "",
      focusedRole: "AXTextArea",
      focusedSubrole: "",
      focusedLabel: "Body",
      focusedPlaceholder: "",
      selectedText: "",
      textBeforeCursor: "你好",
      textAfterCursor: "",
      nearbyTexts: ["上一句"],
      mainContentTexts: ["正文"],
      maxDepthLevel: "L4",
      elapsedMs: 12,
      visitedNodes: 15,
      timedOut: false,
      manualAccessibilityEnabled: false,
    });

    // "Mail"(4) + "Inbox"(5) + "Body"(4) + "你好"(2) + "上一句"(3) + "正文"(2) = 20
    expect(count).toBe(20);
  });
});
