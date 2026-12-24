import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  LANGUAGE_OPTIONS,
  LOCAL_MODELS,
  LOCAL_MODEL_COHERE,
  LOCAL_MODEL_COHERE_METAL_2B,
  LOCAL_MODEL_COHERE_METAL_NANO,
  LOCAL_MODEL_FAMILIES,
  defaultModelKeyForFamily,
  isMetalGpuLocalModel,
  isStreamingLocalModel,
  modelSizesFor,
  normalizeSenseVoiceLanguage,
  normalizeSenseVoiceTranscriptMode,
  supportsTranscriptMode,
} from "./sensevoice.ts";

// 前端模型表是 src-tauri/src/sensevoice/model.rs 的手写副本，这里校验两边一致。
const rustSource = readFileSync(
  join(import.meta.dir, "../../src-tauri/src/sensevoice/model.rs"),
  "utf8",
);

const rustConstants = new Map(
  [...rustSource.matchAll(/pub const (LOCAL_MODEL_[A-Z0-9_]+): &str = "([^"]+)";/g)].map(
    (m) => [m[1], m[2]],
  ),
);

const rustLanguageLists = new Map(
  [
    ...rustSource.matchAll(
      /const ([A-Z0-9_]+_LANGUAGES): &\[&str\] = &\[([\s\S]*?)\];/g,
    ),
  ].map((m) => [m[1], [...m[2].matchAll(/"([^"]+)"/g)].map((item) => item[1])]),
);

const rustSpecs = [...rustSource.matchAll(/const SPEC_[A-Z0-9_]+: LocalModelSpec = LocalModelSpec \{([\s\S]*?)\n\};/g)].map(
  (m) => {
    const body = m[1];
    const field = (name) => body.match(new RegExp(`${name}: ([^,]+),`))[1].trim();
    const resolve = (value) =>
      value.startsWith('"') ? JSON.parse(value) : rustConstants.get(value);
    const languagesField = field("supported_languages");
    const supportedLanguages =
      languagesField === "&[]" ? [] : (rustLanguageLists.get(languagesField) ?? []);
    return {
      key: resolve(field("model_key")),
      family: resolve(field("family")),
      displayName: JSON.parse(field("display_name")),
      modelId: JSON.parse(field("model_id")),
      kind: field("kind"),
      supportedLanguages,
    };
  },
);

describe("local model catalog", () => {
  test("matches the Rust model table", () => {
    const byKey = (a, b) => a.key.localeCompare(b.key);
    const frontend = LOCAL_MODELS.map(
      ({ key, family, displayName, modelId, supportedLanguages }) => ({
        key,
        family,
        displayName,
        modelId,
        supportedLanguages,
      }),
    ).sort(byKey);
    const backend = rustSpecs
      .map(({ key, family, displayName, modelId, supportedLanguages }) => ({
        key,
        family,
        displayName,
        modelId,
        supportedLanguages,
      }))
      .sort(byKey);
    expect(backend.length).toBeGreaterThan(0);
    expect(frontend).toEqual(backend);
  });

  test("every model family has a label", () => {
    const families = new Set(LOCAL_MODELS.map((spec) => spec.family));
    expect(new Set(LOCAL_MODEL_FAMILIES.map((family) => family.key))).toEqual(families);
  });

  test("every supported language exists in LANGUAGE_OPTIONS", () => {
    const known = new Set(LANGUAGE_OPTIONS.map((option) => option.value));
    for (const spec of LOCAL_MODELS) {
      for (const language of spec.supportedLanguages) {
        expect(known.has(language)).toBe(true);
      }
    }
  });

  test("streaming, metal GPU, and transcriptMode flags match the Rust model kind", () => {
    for (const spec of rustSpecs) {
      expect(isStreamingLocalModel(spec.key)).toBe(
        spec.kind === "LocalModelKind::OnlineTransducer",
      );
      expect(isMetalGpuLocalModel(spec.key)).toBe(
        spec.kind === "LocalModelKind::CohereMetal",
      );
      expect(supportsTranscriptMode(spec.key)).toBe(
        spec.kind === "LocalModelKind::CohereTranscribe" ||
          spec.kind === "LocalModelKind::CohereMetal",
      );
    }
  });

  test("filters and prioritizes Cohere Metal sizes by platform capability", () => {
    const withoutMetal = modelSizesFor(LOCAL_MODEL_COHERE, {
      cohereMetalSupported: false,
    }).map((spec) => spec.key);
    expect(withoutMetal).toEqual([
      LOCAL_MODEL_COHERE,
      "sherpa-onnx-cohere-transcribe-fp32",
    ]);
    expect(
      defaultModelKeyForFamily(LOCAL_MODEL_COHERE, { cohereMetalSupported: false }),
    ).toBe(LOCAL_MODEL_COHERE);

    const withMetal = modelSizesFor(LOCAL_MODEL_COHERE, {
      cohereMetalSupported: true,
    }).map((spec) => spec.key);
    expect(withMetal).toEqual([
      LOCAL_MODEL_COHERE_METAL_NANO,
      LOCAL_MODEL_COHERE_METAL_2B,
      LOCAL_MODEL_COHERE,
      "sherpa-onnx-cohere-transcribe-fp32",
    ]);
    expect(
      defaultModelKeyForFamily(LOCAL_MODEL_COHERE, { cohereMetalSupported: true }),
    ).toBe(LOCAL_MODEL_COHERE_METAL_NANO);
  });

  test("normalizes Cohere languages and transcript modes", () => {
    expect(normalizeSenseVoiceLanguage("fr", LOCAL_MODEL_COHERE)).toBe("fr");
    expect(normalizeSenseVoiceLanguage("fr", LOCAL_MODEL_COHERE_METAL_2B)).toBe("fr");
    expect(normalizeSenseVoiceLanguage("auto", LOCAL_MODEL_COHERE_METAL_NANO)).toBe("auto");
    expect(normalizeSenseVoiceLanguage("yue", LOCAL_MODEL_COHERE)).toBe("auto");

    expect(normalizeSenseVoiceTranscriptMode("clean")).toBe("clean");
    expect(normalizeSenseVoiceTranscriptMode("verbatim")).toBe("verbatim");
    expect(normalizeSenseVoiceTranscriptMode("VERBATIM")).toBe("verbatim");
    expect(normalizeSenseVoiceTranscriptMode("unknown")).toBe("clean");
    expect(normalizeSenseVoiceTranscriptMode(undefined)).toBe("clean");
  });
});
