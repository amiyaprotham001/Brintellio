import { isRecord, optionalText, validDate } from "@/lib/discover/contracts";
import { isSafeWorkspaceId } from "@/lib/workspace/contracts";

export type AlertStatus = "active" | "paused" | "pending" | "failed" | "disabled";
export type AlertOption = { id: string; label: string };
export type AlertHistoryEvent = { id: string; occurredAt: string; message: string };
export type AlertPreferences = { id: string; label: string; enabled: boolean; editable: boolean };

export type AlertItem = {
  id: string;
  name: string;
  status: AlertStatus;
  topic: string | null;
  keywords: string[];
  sourceIds: string[];
  scheduleId: string | null;
  timeZone: string | null;
  nextRunAt: string | null;
  actions: { edit: boolean; pause: boolean; resume: boolean; delete: boolean };
  history: AlertHistoryEvent[];
};

export type AlertCapabilities = {
  create: boolean;
  topic: boolean;
  keywords: boolean;
  sourceFilters: AlertOption[];
  schedules: AlertOption[];
  history: boolean;
  notificationPreferences: boolean;
  scheduler: boolean;
  delivery: boolean;
  configurationOnly: boolean;
};

export type AlertWorkspaceData = {
  alerts: AlertItem[];
  capabilities: AlertCapabilities;
  preferences: AlertPreferences[];
};

const alertStatuses = new Set<AlertStatus>(["active", "paused", "pending", "failed", "disabled"]);

function parseOptions(value: unknown): AlertOption[] | null {
  if (!Array.isArray(value)) return null;
  const seen = new Set<string>();
  const options: AlertOption[] = [];
  for (const item of value) {
    if (!isRecord(item) || typeof item.id !== "string" || !item.id.trim() || typeof item.label !== "string" || !item.label.trim() || seen.has(item.id)) return null;
    seen.add(item.id);
    options.push({ id: item.id, label: item.label.trim() });
  }
  return options;
}

function textList(value: unknown) {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string" && Boolean(item.trim())).map((item) => item.trim()) : [];
}

function parseAlert(value: unknown): AlertItem | null {
  if (!isRecord(value) || typeof value.id !== "string" || !isSafeWorkspaceId(value.id) || typeof value.name !== "string" || !value.name.trim() || typeof value.status !== "string" || !alertStatuses.has(value.status as AlertStatus)) return null;
  const rawActions = isRecord(value.actions) ? value.actions : {};
  const history = Array.isArray(value.history) ? value.history.flatMap((event): AlertHistoryEvent[] => {
    if (!isRecord(event) || typeof event.id !== "string" || typeof event.message !== "string" || !event.message.trim()) return [];
    const occurredAt = validDate(event.occurredAt);
    return occurredAt ? [{ id: event.id, occurredAt, message: event.message.trim() }] : [];
  }) : [];
  return {
    id: value.id,
    name: value.name.trim(),
    status: value.status as AlertStatus,
    topic: optionalText(value.topic),
    keywords: textList(value.keywords),
    sourceIds: textList(value.sourceIds),
    scheduleId: optionalText(value.scheduleId),
    timeZone: optionalText(value.timeZone),
    nextRunAt: validDate(value.nextRunAt),
    actions: {
      edit: rawActions.edit === true,
      pause: rawActions.pause === true,
      resume: rawActions.resume === true,
      delete: rawActions.delete === true,
    },
    history,
  };
}

export function parseAlertWorkspace(value: unknown): AlertWorkspaceData | null {
  if (!isRecord(value) || !isRecord(value.data) || !Array.isArray(value.data.alerts) || !isRecord(value.data.capabilities)) return null;
  const rawCapabilities = value.data.capabilities;
  const sourceFilters = parseOptions(rawCapabilities.sourceFilters);
  const schedules = parseOptions(rawCapabilities.schedules);
  if (sourceFilters === null || schedules === null || typeof rawCapabilities.create !== "boolean" || typeof rawCapabilities.topic !== "boolean" || typeof rawCapabilities.keywords !== "boolean" || typeof rawCapabilities.history !== "boolean" || typeof rawCapabilities.notificationPreferences !== "boolean") return null;
  const alerts = value.data.alerts.map(parseAlert);
  if (alerts.some((alert) => alert === null)) return null;
  const rawPreferences = Array.isArray(value.data.preferences) ? value.data.preferences : [];
  const preferences = rawPreferences.flatMap((item): AlertPreferences[] => {
    if (!isRecord(item) || typeof item.id !== "string" || !item.id.trim() || typeof item.label !== "string" || !item.label.trim() || typeof item.enabled !== "boolean" || typeof item.editable !== "boolean") return [];
    return [{ id: item.id, label: item.label.trim(), enabled: item.enabled, editable: item.editable && rawCapabilities.delivery === true }];
  });
  return {
    alerts: alerts as AlertItem[],
    capabilities: { create: rawCapabilities.create, topic: rawCapabilities.topic, keywords: rawCapabilities.keywords, sourceFilters, schedules, history: rawCapabilities.history, notificationPreferences: rawCapabilities.notificationPreferences, scheduler: rawCapabilities.scheduler === true, delivery: rawCapabilities.delivery === true, configurationOnly: rawCapabilities.configurationOnly === true },
    preferences,
  };
}

export function parseAlertMutation(value: unknown): AlertItem | null {
  if (!isRecord(value) || !isRecord(value.data)) return null;
  return parseAlert(value.data.alert);
}

export function parseAlertPreferences(value: unknown): AlertPreferences[] | null {
  if (!isRecord(value) || !isRecord(value.data) || !Array.isArray(value.data.preferences)) return null;
  const preferences: AlertPreferences[] = [];
  for (const item of value.data.preferences) {
    if (!isRecord(item) || typeof item.id !== "string" || !item.id.trim() || typeof item.label !== "string" || !item.label.trim() || typeof item.enabled !== "boolean" || typeof item.editable !== "boolean") return null;
    preferences.push({ id: item.id, label: item.label.trim(), enabled: item.enabled, editable: item.editable });
  }
  return preferences;
}
