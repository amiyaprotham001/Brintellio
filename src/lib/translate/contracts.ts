import { isRecord, validDate } from "@/lib/discover/contracts";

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
  status: "queued" | "running" | "completed" | "failed" | "cancelled";
  result: TranslationResult | null;
  failure: string | null;
};
export type TranslationHistoryItem = { id: string; status: TranslationTask["status"]; text: string; mode: TranslateMode; createdAt: string };

function unwrapData(value: unknown): Record<string, unknown> | null {
  if (!isRecord(value)) return null;
  return isRecord(value.data) ? value.data : value;
}

function parseOptions(value: unknown, caseInsensitive = false): TranslateOption[] | null {
  if (!Array.isArray(value)) return null;
  const seen = new Set<string>();
  const options: TranslateOption[] = [];
  for (const item of value) {
    if (!isRecord(item) || typeof item.code !== "string" || !item.code.trim() || typeof item.label !== "string" || !item.label.trim()) return null;
    const code = item.code.trim();
    const key = caseInsensitive ? code.toLowerCase() : code;
    if (seen.has(key)) return null;
    seen.add(key);
    options.push({ code, label: item.label.trim() });
  }
  return options;
}

export function parseTranslateCapabilities(value: unknown): TranslateCapabilities | null {
  const data = unwrapData(value);
  if (!data || typeof data.enabled !== "boolean" || typeof data.autoDetect !== "boolean" || !Number.isInteger(data.maxInputCharacters) || (data.maxInputCharacters as number) < 1) return null;
  const languages = parseOptions(data.languages, true);
  const simplificationStyles = parseOptions(data.simplificationStyles);
  if (!languages || !simplificationStyles || (data.enabled && languages.length === 0) || (data.autoDetect && (!data.enabled || languages.some((language) => language.code.toLowerCase() === "auto")))) return null;
  return { enabled: data.enabled, autoDetect: data.autoDetect, languages, simplificationStyles, maxInputCharacters: data.maxInputCharacters as number };
}

export function parseTranslationResult(value: unknown): TranslationResult | null {
  const data = unwrapData(value);
  if (!data) return null;
  const result = isRecord(data.result) ? data.result : data;
  if ((result.mode !== "translate" && result.mode !== "simplify") || typeof result.output !== "string" || !result.output.trim() || typeof result.targetLanguage !== "string" || !result.targetLanguage.trim()) return null;
  if (result.sourceLanguage != null && (typeof result.sourceLanguage !== "string" || !result.sourceLanguage.trim())) return null;
  if (result.style != null && (typeof result.style !== "string" || !result.style.trim())) return null;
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
  if (typeof id !== "string" || !id.trim() || !["queued", "running", "completed", "failed", "cancelled"].includes(String(data.status))) return null;
  const status = data.status as TranslationTask["status"];
  const result = status === "completed" ? parseTranslationResult(data.result) : null;
  if (status === "completed" && !result) return null;
  return { id, status, result, failure: status === "failed" ? "The translation service reported that this task failed." : null };
}

export function parseTranslationHistory(value: unknown) {
  if (!isRecord(value) || !Array.isArray(value.data) || !isRecord(value.page) || (value.page.nextCursor !== null && typeof value.page.nextCursor !== "string")) return null;
  const items = value.data.map((item): TranslationHistoryItem | null => {
    if (!isRecord(item) || typeof item.id !== "string" || !item.id || typeof item.text !== "string" || !["translate", "simplify"].includes(String(item.mode))) return null;
    if (!["queued", "running", "completed", "failed", "cancelled"].includes(String(item.status)) || !validDate(item.createdAt)) return null;
    return { id: item.id, status: item.status as TranslationHistoryItem["status"], text: item.text, mode: item.mode as TranslateMode, createdAt: item.createdAt as string };
  });
  if (items.some((item) => item === null)) return null;
  return { items: items as TranslationHistoryItem[], nextCursor: value.page.nextCursor as string | null };
}
