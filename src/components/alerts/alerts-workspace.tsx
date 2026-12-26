"use client";

import { fetchApi as fetch } from "@/lib/api/client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { BellRing, LoaderCircle, Pencil, Plus, RefreshCw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { PageHeader } from "@/components/shell/page-header";
import { ConfirmationDialog } from "@/components/ui/confirmation-dialog";
import { formatDiscoverDate } from "@/lib/discover/contracts";
import {
  parseAlertMutation,
  parseAlertPreferences,
  parseAlertWorkspace,
  type AlertCapabilities,
  type AlertItem,
  type AlertPreferences,
} from "@/lib/alerts/contracts";

type AlertDraft = { id: string | null; name: string; topic: string; keywords: string; sourceIds: string[]; scheduleId: string };
type LoadStatus = "loading" | "ready" | "error";

const emptyDraft: AlertDraft = { id: null, name: "", topic: "", keywords: "", sourceIds: [], scheduleId: "" };

function formatStatus(status: string) {
  return status.replace(/_/g, " ");
}

function formatRunAt(value: string) {
  const formatter = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });
  return `${formatter.format(new Date(value))} (${formatter.resolvedOptions().timeZone})`;
}

function alertRequestError(status: number) {
  if (status === 401) return "Your session could not be verified. Sign in again to manage alerts.";
  if (status === 403) return "You are not authorized to change this alert.";
  if (status === 404) return "The monitoring service or requested alert is unavailable.";
  return "The alert service could not complete this request.";
}

function makeDraft(alert: AlertItem): AlertDraft {
  return { id: alert.id, name: alert.name, topic: alert.topic ?? "", keywords: alert.keywords.join(", "), sourceIds: alert.sourceIds, scheduleId: alert.scheduleId ?? "" };
}

function validateDraft(draft: AlertDraft, capabilities: AlertCapabilities) {
  if (!draft.name.trim()) return "Enter an alert name.";
  if (draft.name.trim().length > 80) return "Alert names must be 80 characters or fewer.";
  const topic = draft.topic.trim();
  if (capabilities.topic && topic.length > 120) return "Topics must be 120 characters or fewer.";
  const keywords = draft.keywords.split(/[\n,]/).map((item) => item.trim()).filter(Boolean);
  if (keywords.some((keyword) => keyword.length > 80)) return "Each keyword must be 80 characters or fewer.";
  if (keywords.length > 10) return "Use no more than 10 keywords per alert.";
  if (!capabilities.topic && !capabilities.keywords) return "The backend has not configured topic or keyword monitoring.";
  if (capabilities.topic && !topic && capabilities.keywords && keywords.length === 0) return "Enter a topic or at least one keyword.";
  if (capabilities.topic && !capabilities.keywords && !topic) return "Enter a monitoring topic.";
  if (!capabilities.topic && capabilities.keywords && keywords.length === 0) return "Enter at least one keyword.";
  if (capabilities.scheduler && !capabilities.schedules.some((schedule) => schedule.id === draft.scheduleId)) return "Choose a schedule supported by the monitoring service.";
  if (!capabilities.scheduler && !capabilities.configurationOnly) return "Alert creation is unavailable until a scheduler is configured.";
  if (capabilities.sourceFilters.length > 0 && draft.sourceIds.some((id) => !capabilities.sourceFilters.some((source) => source.id === id))) return "Remove source filters that are no longer supported by the monitoring service.";
  return "";
}

function AlertForm({ draft, capabilities, busy, uncertain, error, onChange, onSubmit, onCancel }: {
  draft: AlertDraft;
  capabilities: AlertCapabilities;
  busy: boolean;
  uncertain: boolean;
  error: string;
  onChange: (draft: AlertDraft) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onCancel: () => void;
}) {
  const nameInvalid = error.startsWith("Enter an alert name") || error.startsWith("Alert names");
  const topicInvalid = error.startsWith("Topics") || error.startsWith("Enter a monitoring topic") || error.startsWith("Enter a topic");
  const keywordsInvalid = error.startsWith("Each keyword") || error.startsWith("Use no more") || error.startsWith("Enter at least one keyword") || error.startsWith("Enter a topic");
  const scheduleInvalid = error.startsWith("Choose a schedule");
  const sourcesInvalid = error.startsWith("Remove source filters");
  return <form onSubmit={onSubmit} noValidate aria-label={draft.id ? "Edit alert form" : "Create alert form"} className="space-y-4 rounded-xl border border-border bg-card p-4 shadow-soft sm:p-6">
    <h3 className="font-editorial text-lg">{draft.id ? "Edit alert" : "Create alert"}</h3>
    <label className="block space-y-1.5"><span className="text-sm font-medium">Alert name <span className="text-destructive">*</span></span><Input required maxLength={80} value={draft.name} onChange={(event) => onChange({ ...draft, name: event.target.value })} aria-label="Alert name" aria-invalid={nameInvalid || undefined} aria-describedby={nameInvalid ? "alert-form-error" : undefined} placeholder="Name this monitoring alert" /><span className="block text-right text-xs tabular-nums text-muted-foreground">{draft.name.length}/80</span></label>
    {capabilities.topic && <label className="block space-y-1.5"><span className="text-sm font-medium">Monitoring topic{capabilities.keywords && <span className="font-normal text-muted-foreground"> · optional when keywords are supplied</span>}{!capabilities.keywords && <span className="text-destructive"> *</span>}</span><Input required={!capabilities.keywords} maxLength={120} value={draft.topic} onChange={(event) => onChange({ ...draft, topic: event.target.value })} aria-label="Monitoring topic" aria-invalid={topicInvalid || undefined} aria-describedby={topicInvalid ? "alert-form-error" : undefined} placeholder="A topic returned to the monitoring service" /><span className="flex justify-between gap-2 text-xs text-muted-foreground"><span>The service monitors this topic only after it accepts the alert.</span><span className="shrink-0 tabular-nums">{draft.topic.length}/120</span></span></label>}
    {capabilities.keywords && <label className="block space-y-1.5"><span className="text-sm font-medium">Keywords{capabilities.topic && <span className="font-normal text-muted-foreground"> · optional when a topic is supplied</span>}{!capabilities.topic && <span className="text-destructive"> *</span>}</span><Textarea required={!capabilities.topic} maxLength={900} value={draft.keywords} onChange={(event) => onChange({ ...draft, keywords: event.target.value })} aria-label="Alert keywords" aria-invalid={keywordsInvalid || undefined} aria-describedby={keywordsInvalid ? "alert-form-error" : undefined} placeholder="Separate keywords with commas or new lines" /><span className="flex justify-between gap-2 text-xs text-muted-foreground"><span>Up to 10 keywords, 80 characters each. The backend applies the matching logic.</span><span className="shrink-0 tabular-nums">{draft.keywords.length}/900</span></span></label>}
    {capabilities.sourceFilters.length > 0 && <fieldset aria-invalid={sourcesInvalid || undefined} aria-describedby={sourcesInvalid ? "alert-form-error" : undefined} className="space-y-2 rounded-md border border-border p-3 sm:p-4"><legend className="px-1 text-sm font-medium">Source filters</legend><div className="grid gap-2 sm:grid-cols-2">{capabilities.sourceFilters.map((source) => <label key={source.id} className="flex min-w-0 items-start gap-2 text-sm"><Checkbox checked={draft.sourceIds.includes(source.id)} onCheckedChange={(checked) => onChange({ ...draft, sourceIds: checked === true ? [...new Set([...draft.sourceIds, source.id])] : draft.sourceIds.filter((id) => id !== source.id) })} className="mt-0.5" /><span className="break-words">{source.label}</span></label>)}{draft.sourceIds.filter((id) => !capabilities.sourceFilters.some((source) => source.id === id)).map((id) => <label key={id} className="flex min-w-0 items-start gap-2 text-sm text-muted-foreground"><Checkbox checked onCheckedChange={() => onChange({ ...draft, sourceIds: draft.sourceIds.filter((sourceId) => sourceId !== id) })} className="mt-0.5" /><span className="break-words">Unavailable source filter {id} (remove)</span></label>)}</div></fieldset>}
    {capabilities.schedules.length > 0 ? <label className="block space-y-1.5"><span className="text-sm font-medium">Check frequency <span className="text-destructive">*</span></span><NativeSelect aria-label="Alert frequency" aria-invalid={scheduleInvalid || undefined} aria-describedby={scheduleInvalid ? "alert-form-error" : undefined} required value={draft.scheduleId} onChange={(event) => onChange({ ...draft, scheduleId: event.target.value })}><option value="">Choose a backend-supported schedule</option>{capabilities.schedules.map((schedule) => <option key={schedule.id} value={schedule.id}>{schedule.label}</option>)}</NativeSelect><span className="text-xs text-muted-foreground">Choose only a schedule offered by the monitoring service.</span></label> : <p role="note" className="rounded-md border border-border bg-muted/20 p-3 text-xs leading-relaxed text-muted-foreground">{capabilities.configurationOnly ? "This saves a paused alert configuration only. No monitoring schedule or delivery service is active." : "No schedule options were advertised. This form does not select or imply a monitoring frequency."}</p>}
    {error && <p id="alert-form-error" role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">{error}</p>}
    <div className="flex flex-col-reverse gap-2 border-t border-border pt-4 sm:flex-row sm:justify-end"><Button type="button" variant="ghost" onClick={onCancel} disabled={busy}>Cancel</Button><Button type="submit" disabled={busy || uncertain || (!capabilities.scheduler && !capabilities.configurationOnly) || (capabilities.scheduler && capabilities.schedules.length === 0)}>{busy && <LoaderCircle aria-hidden="true" className="animate-spin" />}{busy ? "Saving..." : capabilities.configurationOnly ? draft.id ? "Save paused configuration" : "Save paused alert" : draft.id ? "Save alert" : "Create alert"}</Button></div>
  </form>;
}

function AlertCard({ alert, capabilities, busy: actionBusy, error, onEdit, onStatusChange, onDelete }: {
  alert: AlertItem;
  capabilities: AlertCapabilities;
  busy: boolean;
  error: string;
  onEdit: () => void;
  onStatusChange: (status: "active" | "paused") => void;
  onDelete: () => void;
}) {
  const busy = actionBusy;
  const sourceNames = alert.sourceIds.map((id) => capabilities.sourceFilters.find((source) => source.id === id)?.label ?? `Source ${id}`);
  const scheduleName = alert.scheduleId ? capabilities.schedules.find((schedule) => schedule.id === alert.scheduleId)?.label ?? "Configured by service (label unavailable)" : null;
  return <li><article aria-label={`Alert ${alert.name}`} className="rounded-lg border border-border bg-card p-4 sm:p-5"><div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between"><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><h3 className="break-words font-editorial text-lg">{alert.name}</h3><span className="rounded-full border border-border px-2.5 py-1 text-xs capitalize text-muted-foreground">{formatStatus(alert.status)}</span></div>{alert.topic && <p className="mt-2 text-sm"><span className="text-muted-foreground">Topic: </span>{alert.topic}</p>}{alert.keywords.length > 0 && <p className="mt-1 break-words text-sm"><span className="text-muted-foreground">Keywords: </span>{alert.keywords.join(", ")}</p>}{sourceNames.length > 0 && <p className="mt-1 break-words text-sm"><span className="text-muted-foreground">Sources: </span>{sourceNames.join(", ")}</p>}{scheduleName && <p className="mt-1 text-sm"><span className="text-muted-foreground">Frequency: </span>{scheduleName}</p>}{alert.nextRunAt && <p className="mt-1 text-xs text-muted-foreground">Next scheduled check reported by service (local time): {formatRunAt(alert.nextRunAt)}</p>}</div><div className="flex shrink-0 flex-wrap gap-2 sm:justify-end">{alert.actions.edit && <Button type="button" variant="outline" size="sm" onClick={onEdit} disabled={busy}><Pencil aria-hidden="true" />Edit</Button>}{alert.actions.pause && <Button type="button" variant="outline" size="sm" onClick={() => onStatusChange("paused")} disabled={busy}>{busy && <LoaderCircle aria-hidden="true" className="animate-spin" />}Pause</Button>}{alert.actions.resume && <Button type="button" variant="outline" size="sm" onClick={() => onStatusChange("active")} disabled={busy}>{busy && <LoaderCircle aria-hidden="true" className="animate-spin" />}Resume</Button>}{alert.actions.delete && <ConfirmationDialog trigger={<Button type="button" variant="outline" size="sm" disabled={busy}><Trash2 aria-hidden="true" />Delete</Button>} title="Delete this alert?" description={`“${alert.name}” will be removed from your monitoring configuration only after the service confirms deletion.`} confirmLabel="Delete alert" onConfirm={onDelete} />}</div></div>
    {alert.timeZone && <p className="mt-2 break-words text-sm text-muted-foreground">Schedule time zone: {alert.timeZone}</p>}
    {!capabilities.scheduler && <p className="mt-2 text-sm text-muted-foreground">Scheduler availability has not been confirmed; alert controls are disabled.</p>}
    {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
  </article></li>;
}

export function AlertsWorkspace() {
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [capabilities, setCapabilities] = useState<AlertCapabilities | null>(null);
  const [preferences, setPreferences] = useState<AlertPreferences[]>([]);
  const [preferenceDraft, setPreferenceDraft] = useState<AlertPreferences[]>([]);
  const [status, setStatus] = useState<LoadStatus>("loading");
  const [loadError, setLoadError] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const [draft, setDraft] = useState<AlertDraft | null>(null);
  const [formError, setFormError] = useState("");
  const [formBusy, setFormBusy] = useState(false);
  const [formUncertain, setFormUncertain] = useState(false);
  const formInFlight = useRef(false);
  const [alertBusyId, setAlertBusyId] = useState<string | null>(null);
  const [alertErrors, setAlertErrors] = useState<Record<string, string>>({});
  const [preferencesBusy, setPreferencesBusy] = useState(false);
  const preferencesInFlight = useRef(false);
  const [preferencesError, setPreferencesError] = useState("");
  const [preferencesNotice, setPreferencesNotice] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    setStatus("loading");
    setLoadError("");
    setAlerts([]);
    setCapabilities(null);
    void fetch("/api/v1/alerts", { headers: { Accept: "application/json" }, signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(String(response.status));
        const parsed = parseAlertWorkspace(await response.json());
        if (!parsed) throw new Error("response");
        if (controller.signal.aborted) return;
        setAlerts(parsed.alerts);
        setCapabilities(parsed.capabilities);
        setPreferences(parsed.preferences);
        setPreferenceDraft(parsed.preferences);
        setFormUncertain(false);
        setFormError("");
        setStatus("ready");
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        const reason = error instanceof Error ? error.message : "request";
        setLoadError(reason === "404" ? "The monitoring service is not connected. No alerts or schedules are available." : reason === "401" ? "Your session could not be verified. Sign in again to view monitoring configuration." : reason === "403" ? "You are not authorized to view monitoring configuration." : "The backend monitoring configuration could not be loaded.");
        setStatus("error");
      });
    return () => controller.abort();
  }, [refreshKey]);

  function startCreate() {
    setFormError("");
    setDraft({ ...emptyDraft });
  }

  function startEdit(alert: AlertItem) {
    setFormError("");
    setDraft(makeDraft(alert));
  }

  function buildPayload(current: AlertDraft) {
    if (!capabilities) return null;
    const payload: Record<string, unknown> = { name: current.name.trim() };
    if (capabilities.topic) payload.topic = current.topic.trim() || null;
    if (capabilities.keywords) payload.keywords = current.keywords.split(/[\n,]/).map((item) => item.trim()).filter(Boolean);
    if (capabilities.sourceFilters.length) payload.sourceIds = current.sourceIds;
    if (capabilities.schedules.length) {
      payload.scheduleId = current.scheduleId;
      payload.timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    }
    return payload;
  }

  async function saveAlert(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft || !capabilities?.create || (!capabilities.scheduler && !capabilities.configurationOnly) || formInFlight.current || formUncertain) return;
    const validationError = validateDraft(draft, capabilities);
    if (validationError) {
      setFormError(validationError);
      return;
    }
    setFormError("");
    formInFlight.current = true;
    setFormBusy(true);
    try {
      const isEditing = Boolean(draft.id);
      const response = await fetch(isEditing ? `/api/v1/alerts/${encodeURIComponent(draft.id as string)}` : "/api/v1/alerts", {
        method: isEditing ? "PATCH" : "POST",
        headers: { Accept: "application/json", "Content-Type": "application/json" },
        body: JSON.stringify(buildPayload(draft)),
      });
      if (!response.ok) throw new Error(String(response.status));
      if (response.status !== (isEditing ? 200 : 201)) throw new Error("response");
      const parsed = parseAlertMutation(await response.json());
      if (!parsed || (isEditing && parsed.id !== draft.id) || (capabilities.configurationOnly && parsed.status !== "paused")) throw new Error("response");
      setAlerts((current) => isEditing ? current.map((alert) => alert.id === parsed.id ? parsed : alert) : [parsed, ...current]);
      setDraft(null);
    } catch (error) {
      const reason = error instanceof Error ? error.message : "request";
      setFormError(reason === "response" ? "The service did not confirm a valid saved alert. Refresh to check its current state before retrying." : `${alertRequestError(Number(reason))} The result could not be confirmed; refresh before retrying.`);
      setFormUncertain(true);
    } finally {
      formInFlight.current = false;
      setFormBusy(false);
    }
  }

  async function changeAlertStatus(alert: AlertItem, nextStatus: "active" | "paused") {
    if (!capabilities || (!capabilities.scheduler && nextStatus !== "paused")) return;
    setAlertBusyId(alert.id);
    setAlertErrors((current) => ({ ...current, [alert.id]: "" }));
    try {
      const response = await fetch(`/api/v1/alerts/${encodeURIComponent(alert.id)}`, {
        method: "PATCH",
        headers: { Accept: "application/json", "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      if (!response.ok) throw new Error(String(response.status));
      if (response.status !== 200) throw new Error("response");
      const parsed = parseAlertMutation(await response.json());
      if (!parsed || parsed.id !== alert.id || parsed.status !== nextStatus) throw new Error("response");
      setAlerts((current) => current.map((item) => item.id === parsed.id ? parsed : item));
    } catch (error) {
      const reason = error instanceof Error ? error.message : "request";
      setAlertErrors((current) => ({ ...current, [alert.id]: reason === "response" ? "The service did not confirm the alert status change. Refresh to check its current state." : `${alertRequestError(Number(reason))} The result could not be confirmed; refresh to check its current state.` }));
    } finally {
      setAlertBusyId(null);
    }
  }

  async function deleteAlert(alert: AlertItem) {
    if (!capabilities) return;
    setAlertBusyId(alert.id);
    setAlertErrors((current) => ({ ...current, [alert.id]: "" }));
    try {
      const response = await fetch(`/api/v1/alerts/${encodeURIComponent(alert.id)}`, { method: "DELETE", headers: { Accept: "application/json" } });
      if (!response.ok) throw new Error(String(response.status));
      if (response.status !== 204) throw new Error("response");
      setAlerts((current) => current.filter((item) => item.id !== alert.id));
    } catch (error) {
      const reason = error instanceof Error ? error.message : "request";
      setAlertErrors((current) => ({ ...current, [alert.id]: reason === "response" ? "The service did not confirm deletion. The alert remains listed." : `${alertRequestError(Number(reason))} The alert remains listed.` }));
    } finally {
      setAlertBusyId(null);
    }
  }

  async function savePreferences(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!capabilities?.delivery || !capabilities.notificationPreferences || preferencesInFlight.current) return;
    preferencesInFlight.current = true;
    setPreferencesBusy(true);
    setPreferencesError("");
    setPreferencesNotice("");
    const submitted = preferenceDraft.map((preference) => ({ ...preference, enabled: preference.editable ? preference.enabled : preferences.find((current) => current.id === preference.id)?.enabled ?? preference.enabled }));
    try {
      const response = await fetch("/api/v1/alerts/preferences", {
        method: "PATCH",
        headers: { Accept: "application/json", "Content-Type": "application/json" },
        body: JSON.stringify({ preferences: submitted.map(({ id, enabled }) => ({ id, enabled })) }),
      });
      if (!response.ok) throw new Error(String(response.status));
      if (response.status !== 200) throw new Error("response");
      const parsed = parseAlertPreferences(await response.json());
      if (!parsed || parsed.length !== submitted.length || new Set(parsed.map((item) => item.id)).size !== parsed.length || submitted.some((item) => !parsed.some((returned) => returned.id === item.id && returned.enabled === item.enabled))) throw new Error("response");
      setPreferences(parsed);
      setPreferenceDraft(parsed);
      setPreferencesNotice("Notification preferences were saved by the service.");
    } catch (error) {
      const reason = error instanceof Error ? error.message : "request";
      setPreferencesError(reason === "response" ? "The service did not confirm saved notification preferences. Refresh to check their current state." : `${alertRequestError(Number(reason))} The result could not be confirmed; refresh to check the current preferences.`);
    } finally {
      preferencesInFlight.current = false;
      setPreferencesBusy(false);
    }
  }

  const canCreate = Boolean(capabilities?.create && (capabilities.configurationOnly || (capabilities.scheduler && capabilities.schedules.length > 0)) && (capabilities.topic || capabilities.keywords));
  const alertHistory = alerts.flatMap((alert) => alert.history.map((event) => ({ alertName: alert.name, event }))).sort((left, right) => Date.parse(right.event.occurredAt) - Date.parse(left.event.occurredAt));

  return <div className="page-container py-8 sm:py-10 lg:py-12">
    <PageHeader eyebrow="Workspace" title="Alerts" description="Manage monitoring only when the authenticated backend advertises alert capabilities and configuration." actions={<Button type="button" variant="outline" disabled={status === "loading"} onClick={() => setRefreshKey((value) => value + 1)}>{status === "loading" ? <LoaderCircle aria-hidden="true" className="animate-spin" /> : <RefreshCw aria-hidden="true" />}Refresh monitoring configuration</Button>} />

    {status === "loading" && <p role="status" className="mt-6 rounded-lg border border-border px-4 py-9 text-center text-sm text-muted-foreground"><LoaderCircle aria-hidden="true" className="mr-2 inline size-4 animate-spin" />Loading backend monitoring configuration...</p>}
    {status === "error" && <div role="alert" className="mt-6 rounded-lg border border-border px-4 py-8 text-center"><p className="text-sm">{loadError}</p><p className="mt-2 text-xs text-muted-foreground">Required API: GET /api/v1/alerts. No local monitoring state is substituted.</p><Button type="button" variant="outline" className="mt-4" onClick={() => setRefreshKey((value) => value + 1)}>Retry monitoring configuration</Button></div>}

    {status === "ready" && capabilities && <>
      {!capabilities.delivery && <p role="note" className="mt-6 text-sm text-muted-foreground">Delivery service availability has not been confirmed; notification changes are disabled.</p>}
      {capabilities.configurationOnly && <p role="note" className="mt-3 rounded-md border border-border bg-muted/20 p-3 text-sm text-muted-foreground">Alert rules can be saved as paused configuration. No source polling, scheduler, or notification delivery is active.</p>}
      <section aria-label="Monitoring service status" className="mt-6 rounded-lg border border-border bg-muted/20 p-4 sm:p-5"><p className="flex items-start gap-2 text-sm leading-relaxed"><BellRing aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-primary" /><span>{capabilities.create || alerts.length > 0 ? "Monitoring configuration was returned by the backend. Listed status, filters, schedules, and controls reflect that service response." : "The backend has not enabled alert creation or returned any active alert configuration."}</span></p></section>

      <section aria-labelledby="active-alerts-title" className="mt-8"><div className="mb-4 flex flex-wrap items-end justify-between gap-3"><div><h2 id="active-alerts-title" className="font-editorial text-2xl tracking-tight">Monitoring alerts</h2><p className="mt-1 text-sm text-muted-foreground">Active and paused statuses and allowed actions are taken from the monitoring service.</p></div>{canCreate && !draft && <Button type="button" onClick={startCreate}><Plus aria-hidden="true" />Create alert</Button>}</div>
        {formUncertain && <p role="status" className="mb-4 text-sm text-muted-foreground">Refresh monitoring configuration and check the returned alerts before saving another change.</p>}
         {draft && capabilities && <div className="mb-4"><AlertForm draft={draft} capabilities={capabilities} busy={formBusy} uncertain={formUncertain} error={formError} onChange={(nextDraft) => { setDraft(nextDraft); if (!formUncertain) setFormError(""); }} onSubmit={(event) => void saveAlert(event)} onCancel={() => { setDraft(null); if (!formUncertain) setFormError(""); }} /></div>}
        {!canCreate && <p role="status" className="mb-4 rounded-md border border-border px-4 py-3 text-sm text-muted-foreground">Alert creation is unavailable until the service confirms a scheduler, supported frequency and monitoring capability.</p>}
        {alerts.length === 0 ? <div className="rounded-xl border border-border bg-card p-5 text-center shadow-soft sm:p-8"><h3 className="font-editorial text-lg">No alerts returned</h3><p className="mt-2 text-sm leading-relaxed text-muted-foreground">The monitoring service returned no alert records. This does not imply that unreported monitoring is running.</p>{canCreate && !draft && <Button type="button" variant="outline" className="mt-4" onClick={startCreate}><Plus aria-hidden="true" />Create alert</Button>}</div> : <ul className="space-y-3">{alerts.map((alert) => <AlertCard key={alert.id} alert={alert} capabilities={capabilities} busy={alertBusyId === alert.id} error={alertErrors[alert.id] ?? ""} onEdit={() => startEdit(alert)} onStatusChange={(nextStatus) => void changeAlertStatus(alert, nextStatus)} onDelete={() => void deleteAlert(alert)} />)}</ul>}
      </section>

      <section aria-labelledby="alert-history-title" className="mt-9 border-t border-border pt-7"><h2 id="alert-history-title" className="font-editorial text-2xl tracking-tight">Alert history</h2><p className="mt-1 text-sm text-muted-foreground">Events and timestamps are returned by the monitoring service.</p>{!capabilities.history && <p className="mt-4 rounded-md border border-border px-4 py-4 text-sm text-muted-foreground">Alert history is not supported by the current backend configuration.</p>}{capabilities.history && alertHistory.length === 0 && <p className="mt-4 rounded-md border border-border px-4 py-4 text-sm text-muted-foreground">The service has not returned history events for these alerts.</p>}{capabilities.history && alertHistory.length > 0 && <ol className="mt-4 divide-y divide-border rounded-lg border border-border bg-card px-4 sm:px-5">{alertHistory.map(({ alertName, event }) => <li key={`${alertName}-${event.id}`} className="py-4"><p className="text-sm font-medium">{event.message}</p><p className="mt-1 text-xs text-muted-foreground">{alertName} · {formatDiscoverDate(event.occurredAt)}</p></li>)}</ol>}</section>

      <section aria-labelledby="notification-preferences-title" className="mt-9 border-t border-border pt-7"><h2 id="notification-preferences-title" className="font-editorial text-2xl tracking-tight">Notification preferences</h2><p className="mt-1 text-sm text-muted-foreground">Delivery options and current values are supplied by the alert service.</p>{!capabilities.notificationPreferences && <p className="mt-4 rounded-md border border-border px-4 py-4 text-sm text-muted-foreground">Notification preferences are not configured by the backend.</p>}{capabilities.notificationPreferences && preferences.length === 0 && <p className="mt-4 rounded-md border border-border px-4 py-4 text-sm text-muted-foreground">The backend advertises preferences but returned no configurable channels.</p>}{capabilities.notificationPreferences && preferences.length > 0 && <form onSubmit={(event) => void savePreferences(event)} className="mt-4 space-y-4 rounded-lg border border-border bg-card p-4 sm:p-5" aria-label="Notification preferences form"><fieldset className="space-y-3"><legend className="text-sm font-medium">Delivery channels</legend>{preferenceDraft.map((preference) => <label key={preference.id} className="flex items-start gap-3 rounded-md border border-border p-3"><input type="checkbox" checked={preference.enabled} disabled={!preference.editable || preferencesBusy} onChange={(event) => setPreferenceDraft((current) => current.map((item) => item.id === preference.id && item.editable ? { ...item, enabled: event.target.checked } : item))} className="mt-0.5 size-4 accent-primary" /><span><span className="block text-sm font-medium">{preference.label}</span><span className="mt-0.5 block text-xs text-muted-foreground">{preference.editable ? "Configured by the backend and editable." : "Managed by the backend; changes are disabled."}</span></span></label>)}</fieldset>{preferencesError && <p role="alert" className="text-sm text-destructive">{preferencesError}</p>}{preferencesNotice && <p role="status" className="text-sm text-primary">{preferencesNotice}</p>}<Button type="submit" disabled={preferencesBusy || !preferenceDraft.some((item) => item.editable && item.enabled !== preferences.find((current) => current.id === item.id)?.enabled)}>{preferencesBusy && <LoaderCircle aria-hidden="true" className="animate-spin" />}{preferencesBusy ? "Saving preferences..." : "Save notification preferences"}</Button></form>}</section>
    </>}
  </div>;
}
