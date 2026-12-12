import { describe, expect, it } from "vitest";
import { parseTranslateCapabilities, parseTranslationResult, parseTranslationTask } from "./contracts";

const capabilities = { data: {
  enabled: true,
  languages: [{ code: "en", label: "English" }, { code: "bn", label: "Bengali" }],
  autoDetect: true,
  simplificationStyles: [{ code: "plain", label: "Plain language" }],
  maxInputCharacters: 5000,
} };

describe("translation contracts", () => {
  it("parses backend-advertised languages, detection, styles, and limits", () => {
    expect(parseTranslateCapabilities(capabilities)).toEqual(capabilities.data);
    expect(parseTranslateCapabilities({ data: { ...capabilities.data, autoDetect: false } })?.autoDetect).toBe(false);
  });

  it("rejects incomplete capabilities and output without real result text", () => {
    expect(parseTranslateCapabilities({ data: { enabled: true, languages: [], autoDetect: true, simplificationStyles: [], maxInputCharacters: 5000 } })).toBeNull();
    expect(parseTranslationResult({ data: { mode: "translate", output: " ", targetLanguage: "bn" } })).toBeNull();
    expect(parseTranslationResult({ data: { mode: "unsupported", output: "text", targetLanguage: "bn" } })).toBeNull();
  });

  it("parses only returned translation results and asynchronous task states", () => {
    expect(parseTranslationResult({ data: { mode: "simplify", output: "Clear wording.", sourceLanguage: "en", targetLanguage: "en", style: "plain" } })?.output).toBe("Clear wording.");
    expect(parseTranslationTask({ data: { taskId: "task-1", status: "queued" } })?.status).toBe("queued");
    expect(parseTranslationTask({ data: { id: "task-1", status: "completed", result: { mode: "translate", output: "Bonjour", targetLanguage: "fr" } } })?.result?.output).toBe("Bonjour");
    expect(parseTranslationTask({ data: { id: "task-2", status: "failed", failure: "provider credential detail" } })?.failure).toBe("The translation service reported that this task failed.");
    expect(parseTranslationTask({ data: { id: "task-1", status: "completed" } })).toBeNull();
  });
});
