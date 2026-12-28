import { spawn } from "node:child_process";
import { resolve } from "node:path";
import {
  cleanTauriBundleArtifacts,
  getCliOptionValue,
  rootDir,
  tauriBundleDirsForArgs,
} from "./clean-tauri-bundle-artifacts.mjs";
import {
  canRetryDmgBundling,
  prepareDmgBundleRetryState,
  readTauriProductMetadata,
} from "./retry-tauri-dmg.mjs";

const args = process.argv.slice(2);
const tauriBin = resolve(rootDir, "node_modules/.bin/tauri");
const env = { ...process.env };

function run(command, commandArgs) {
  const child = spawn(command, commandArgs, { cwd: rootDir, stdio: "inherit", env });
  return new Promise((resolveCode) => child.on("close", resolveCode));
}

function isDmgBuild(commandArgs) {
  if (process.platform !== "darwin") {
    return false;
  }
  const bundleFlagIndex = commandArgs.findIndex((arg) => arg === "--bundles" || arg === "-b");
  const explicitDmgBundle =
    bundleFlagIndex >= 0 && commandArgs[bundleFlagIndex + 1]?.split(",").includes("dmg");

  return commandArgs[0] === "build" && (explicitDmgBundle || !commandArgs.includes("--bundles"));
}

if (args[0] === "build") {
  // linuxdeploy ships an old strip that cannot parse `.relr.dyn` sections used by
  // newer distro libraries (e.g. Arch), which makes AppImage bundling fail.
  if (process.platform === "linux" && !env.CI && env.NO_STRIP === undefined) {
    env.NO_STRIP = "true";
  }

  // Updater artifacts require the signing key; skip them for local unsigned builds.
  if (!env.TAURI_SIGNING_PRIVATE_KEY) {
    console.warn("TAURI_SIGNING_PRIVATE_KEY is not set; building without updater artifacts.");
    args.push("--config", JSON.stringify({ bundle: { createUpdaterArtifacts: false } }));
  }
}

const bundleDirs = tauriBundleDirsForArgs(args);
const dmgBuild = isDmgBuild(args);
await cleanTauriBundleArtifacts(bundleDirs);
const buildStartedAtMs = dmgBuild ? Date.now() : undefined;
if (dmgBuild) {
  await prepareDmgBundleRetryState(bundleDirs);
}

const code = await run(tauriBin, args);

if (code !== 0 && dmgBuild) {
  const { productName } = await readTauriProductMetadata();
  const target = getCliOptionValue(args, "--target", "-t");
  const primaryBundleDir = bundleDirs[0];
  const eligibleForDmgRetry = await canRetryDmgBundling({
    bundleDir: primaryBundleDir,
    appName: `${productName}.app`,
  });

  if (!eligibleForDmgRetry) {
    console.error("Skipping DMG fallback because Tauri failed before reaching DMG bundling.");
    process.exit(code ?? 1);
  }

  console.warn("Tauri DMG bundling failed; retrying with the project DMG fallback.");
  const retryArgs = [
    resolve(rootDir, "scripts/retry-tauri-dmg.mjs"),
    "--build-started-at",
    String(buildStartedAtMs),
  ];
  if (target) {
    retryArgs.push("--target", target);
  }
  const retryCode = await run("bun", retryArgs);
  if (retryCode === 0) {
    console.warn("DMG fallback completed successfully.");
  }
  process.exit(retryCode ?? 1);
}

process.exit(code ?? 1);
