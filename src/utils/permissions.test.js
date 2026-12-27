import { describe, expect, test } from "bun:test";
import zhTranslation from "../i18n/locales/zh-CN/translation.json";
import enTranslation from "../i18n/locales/en/translation.json";
import {
  buildPermissionGuideCopy,
  canStartMicrophoneTest,
  isMacOSPermissionApproved,
} from "./permissions.ts";

function resolveKey(dict, key) {
  return key.split(".").reduce((acc, part) => acc?.[part], dict);
}

describe("canStartMicrophoneTest", () => {
  test("allows microphone tests on non-macOS platforms", () => {
    expect(canStartMicrophoneTest(false, "denied")).toBe(true);
  });

  test("allows microphone tests when macOS microphone permission is approved", () => {
    expect(canStartMicrophoneTest(true, "authorized")).toBe(true);
    expect(canStartMicrophoneTest(true, "approved")).toBe(true);
  });

  test("blocks microphone tests when macOS microphone permission is missing", () => {
    expect(canStartMicrophoneTest(true, "notDetermined")).toBe(false);
    expect(canStartMicrophoneTest(true, "restricted")).toBe(false);
    expect(canStartMicrophoneTest(true, "denied")).toBe(false);
    expect(canStartMicrophoneTest(true, "unknown")).toBe(false);
  });
});

describe("buildPermissionGuideCopy", () => {
  test("builds localized accessibility guide copy with delete-and-replace guidance", () => {
    const zh = buildPermissionGuideCopy("accessibility", (key) =>
      resolveKey(zhTranslation, key),
    );
    expect(zh.title).toContain("辅助功能");
    expect(zh.body).toContain("删除");
    expect(zh.body).toContain("覆盖");
    expect(zh.dragHint.length).toBeGreaterThan(0);
    expect(zh.revealLabel.length).toBeGreaterThan(0);
    expect(zh.closeLabel.length).toBeGreaterThan(0);

    const en = buildPermissionGuideCopy("accessibility", (key) =>
      resolveKey(enTranslation, key),
    );
    expect(en.title).toContain("Accessibility");
    expect(en.body.toLowerCase()).toContain("delete");
    expect(en.body.toLowerCase()).toContain("replace");
  });

  test("builds localized microphone guide copy", () => {
    const zh = buildPermissionGuideCopy("microphone", (key) =>
      resolveKey(zhTranslation, key),
    );
    expect(zh.title).toContain("麦克风");
    expect(zh.body.length).toBeGreaterThan(0);
    expect(isMacOSPermissionApproved("authorized")).toBe(true);
    expect(isMacOSPermissionApproved("denied")).toBe(false);
  });
});
