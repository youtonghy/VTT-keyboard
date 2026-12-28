import { mkdir, mkdtemp, stat, utimes, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { describe, expect, test } from "bun:test";
import {
  canRetryDmgBundling,
  hasFreshValidDmg,
  parseBuildStartedAtMs,
  prepareDmgBundleRetryState,
  resolveDmgBundlePaths,
  resolveDmgTargetArch,
} from "./retry-tauri-dmg.mjs";

describe("prepareDmgBundleRetryState & canRetryDmgBundling", () => {
  test("blocks DMG retry when build fails before Tauri writes a fresh bundle_dmg.sh", async () => {
    const bundleDir = await mkdtemp(join(tmpdir(), "vtt-dmg-guard-"));
    const dmgDir = join(bundleDir, "dmg");
    const appDir = join(bundleDir, "macos", "vtt-keyboard.app");
    const staleScript = join(dmgDir, "bundle_dmg.sh");
    const staleDmg = join(dmgDir, "vtt-keyboard_0.0.0-dev_aarch64.dmg");

    await mkdir(dmgDir, { recursive: true });
    await mkdir(appDir, { recursive: true });
    await writeFile(staleScript, "#!/bin/bash\n");
    await writeFile(staleDmg, "stale-dmg-bytes");

    await prepareDmgBundleRetryState([bundleDir]);

    await expect(stat(staleScript)).rejects.toMatchObject({ code: "ENOENT" });
    await expect(stat(staleDmg)).resolves.toMatchObject({ size: 15 });
    await expect(
      canRetryDmgBundling({ bundleDir, appName: "vtt-keyboard.app" }),
    ).resolves.toBe(false);
  });

  test("allows DMG retry when both fresh bundle_dmg.sh and app bundle exist", async () => {
    const bundleDir = await mkdtemp(join(tmpdir(), "vtt-dmg-guard-"));
    const dmgDir = join(bundleDir, "dmg");
    const appDir = join(bundleDir, "macos", "vtt-keyboard.app");

    await mkdir(dmgDir, { recursive: true });
    await mkdir(appDir, { recursive: true });
    await writeFile(join(dmgDir, "bundle_dmg.sh"), "#!/bin/bash\n");

    await expect(
      canRetryDmgBundling({ bundleDir, appName: "vtt-keyboard.app" }),
    ).resolves.toBe(true);
  });

  test("blocks DMG retry when app bundle is missing even if bundle_dmg.sh exists", async () => {
    const bundleDir = await mkdtemp(join(tmpdir(), "vtt-dmg-guard-"));
    const dmgDir = join(bundleDir, "dmg");

    await mkdir(dmgDir, { recursive: true });
    await writeFile(join(dmgDir, "bundle_dmg.sh"), "#!/bin/bash\n");

    await expect(
      canRetryDmgBundling({ bundleDir, appName: "vtt-keyboard.app" }),
    ).resolves.toBe(false);
  });
});

describe("hasFreshValidDmg", () => {
  test("rejects stale DMG files created before buildStartedAtMs", async () => {
    const dir = await mkdtemp(join(tmpdir(), "vtt-dmg-fresh-"));
    const dmgPath = join(dir, "vtt-keyboard_0.0.0-dev_aarch64.dmg");
    await writeFile(dmgPath, "old-dmg");
    await utimes(dmgPath, new Date(1_700_000_000_000), new Date(1_700_000_000_000));

    await expect(hasFreshValidDmg(dmgPath, 1_700_000_010_000)).resolves.toBe(false);
    await expect(hasFreshValidDmg(dmgPath, undefined)).resolves.toBe(false);
  });

  test("accepts non-empty DMG files created during the current build", async () => {
    const dir = await mkdtemp(join(tmpdir(), "vtt-dmg-fresh-"));
    const dmgPath = join(dir, "vtt-keyboard_0.0.0-dev_aarch64.dmg");
    await writeFile(dmgPath, "new-dmg");
    await utimes(dmgPath, new Date(1_700_000_020_000), new Date(1_700_000_020_000));

    await expect(hasFreshValidDmg(dmgPath, 1_700_000_010_000)).resolves.toBe(true);
  });

  test("rejects empty DMG files even if freshly created", async () => {
    const dir = await mkdtemp(join(tmpdir(), "vtt-dmg-fresh-"));
    const dmgPath = join(dir, "empty.dmg");
    await writeFile(dmgPath, "");
    await utimes(dmgPath, new Date(1_700_000_020_000), new Date(1_700_000_020_000));

    await expect(hasFreshValidDmg(dmgPath, 1_700_000_010_000)).resolves.toBe(false);
  });
});

describe("resolveDmgBundlePaths & CLI helpers", () => {
  test("resolves target-specific bundle paths and target arch", () => {
    const paths = resolveDmgBundlePaths({
      baseDir: "/repo",
      target: "aarch64-apple-darwin",
      productName: "vtt-keyboard",
      version: "0.2.0",
      hostArch: "x64",
    });

    expect(paths.bundleDir).toBe("/repo/src-tauri/target/aarch64-apple-darwin/release/bundle");
    expect(paths.outputDmg).toBe(
      "/repo/src-tauri/target/aarch64-apple-darwin/release/bundle/dmg/vtt-keyboard_0.2.0_aarch64.dmg",
    );
    expect(resolveDmgTargetArch("x86_64-apple-darwin", "arm64")).toBe("x64");
    expect(resolveDmgTargetArch("universal-apple-darwin", "arm64")).toBe("universal");
    expect(resolveDmgTargetArch(undefined, "arm64")).toBe("aarch64");
  });

  test("parses --build-started-at timestamps safely", () => {
    expect(parseBuildStartedAtMs(["--build-started-at", "1700000010000"])).toBe(1700000010000);
    expect(parseBuildStartedAtMs(["--build-started-at=1700000010000"])).toBe(1700000010000);
    expect(parseBuildStartedAtMs(["--build-started-at", "not-a-number"])).toBeUndefined();
    expect(parseBuildStartedAtMs([])).toBeUndefined();
  });
});
