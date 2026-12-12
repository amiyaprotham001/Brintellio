import { isRecord } from "@/lib/discover/contracts";

export type TranslateOption = { code: string; label: string };
export type TranslateMode = "translate" | "simplify";

export type TranslateCapabilities = {
  enabled: boolean;
  languages: TranslateOption[];
  autoDetect: boolean;
  simplificationStyles: TranslateOption[];
  maxInputCharacters: number;
};

export type TranslationResult = {
  mode: TranslateMode;
  output: string;
  sourceLanguage: string | null;
  targetLanguage: string;
  style: string | null;
};

export type TranslationTask = {
  id: string;
  status: "queued" | "running" | "completed" | "failed";
  result: TranslationResult | null;
  failure: string | null;
};

function unwrapData(value: unknown): Record<string, unknown> | null {
  if (!isRecord(value)) return null;
  return isRecord(value.data) ? value.data : value;
}

function parseOptions(value: unknown): TranslateOption[] | null {
  if (!Array.isArray(value)) return null;
  const seen = new Set<string>();
  const options: TranslateOption[] = [];
  for (const item of value) {
    if (!isRecord(item) || typeof item.code !== "string" || !item.code.trim() || typeof item.label !== "string" || !item.label.trim() || seen.has(item.code)) return null;
    seen.add(item.code);
    options.push({ code: item.code.trim(), label: item.label.trim() });
  }
  return options;
}

export function parseTranslateCapabilities(value: unknown): TranslateCapabilities | null {
  const data = unwrapData(value);
  if (!data || typeof data.enabled !== "boolean" || typeof data.autoDetect !== "boolean" || !Number.isInteger(data.maxInputCharacters) || (data.maxInputCharacters as number) < 1) return null;
  const languages = parseOptions(data.languages);
  const simplificationStyles = parseOptions(data.simplificationStyles);
  if (!languages || !simplificationStyles || (data.enabled && languages.length === 0) || (data.autoDetect && !data.enabled)) return null;
  return { enabled: data.enabled, autoDetect: data.autoDetect, languages, simplificationStyles, maxInputCharacters: data.maxInputCharacters as number };
}

export function parseTranslationResult(value: unknown): TranslationResult | null {
  const data = unwrapData(value);
  if (!data) return null;
  const result = isRecord(data.result) ? data.result : data;
  if ((result.mode !== "translate" && result.mode !== "simplify") || typeof result.output !== "string" || !result.output.trim() || typeof result.targetLanguage !== "string" || !result.targetLanguage.trim()) return null;
  return {
    mode: result.mode,
    output: result.output,
    sourceLanguage: typeof result.sourceLanguage === "string" && result.sourceLanguage.trim() ? result.sourceLanguage.trim() : null,
    targetLanguage: result.targetLanguage.trim(),
    style: typeof result.style === "string" && result.style.trim() ? result.style.trim() : null,
  };
}

export function parseTranslationTask(value: unknown): TranslationTask | null {
  const data = unwrapData(value);
  if (!data) return null;
  const id = typeof data.id === "string" ? data.id : data.taskId;
  if (typeof id !== "string" || !id.trim() || !["queued", "running", "completed", "failed"].includes(String(data.status))) return null;
  const status = data.status as TranslationTask["status"];
  const result = status === "completed" ? parseTranslationResult(data.result) : null;
  if (status === "completed" && !result) return null;
  const rawFailure = isRecord(data.failure) ? data.failure.message : data.failure;
  return { id, status, result, failure: typeof rawFailure === "string" && rawFailure.trim() ? rawFailure.trim() : null };
}
