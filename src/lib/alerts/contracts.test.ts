import { describe, expect, it } from "vitest";
import { parseAlertMutation, parseAlertWorkspace } from "./contracts";

const workspace = {
  data: {
    alerts: [{ id: "alert-1", name: "Transit updates", status: "active", topic: "Public transit", keywords: ["funding"], sourceIds: ["source-1"], scheduleId: "daily", nextRunAt: "2026-10-20T14:30:00Z", actions: { edit: true, pause: true, resume: false, delete: true }, history: [{ id: "event-1", occurredAt: "2026-10-19T10:00:00Z", message: "A matching article was found." }] }],
    capabilities: { create: true, topic: true, keywords: true, sourceFilters: [{ id: "source-1", label: "Agency feed" }], schedules: [{ id: "daily", label: "Daily" }], history: true, notificationPreferences: true, scheduler: true, delivery: true },
    preferences: [{ id: "email", label: "Email", enabled: false, editable: true }],
  },
};

describe("alert contracts", () => {
  it("parses backend monitoring options, actions, timestamps, history, and preferences", () => {
    const result = parseAlertWorkspace(workspace);
    expect(result?.alerts[0].actions).toEqual({ edit: true, pause: true, resume: false, delete: true });
    expect(result?.alerts[0].history[0].message).toBe("A matching article was found.");
    expect(result?.capabilities.schedules).toEqual([{ id: "daily", label: "Daily" }]);
    expect(result?.preferences[0].editable).toBe(true);
  });

  it("rejects missing backend capability configuration and malformed mutation responses", () => {
    expect(parseAlertWorkspace({ data: { alerts: [], capabilities: {} } })).toBeNull();
    expect(parseAlertWorkspace({ data: { ...workspace.data, alerts: [{ ...workspace.data.alerts[0], status: "invented" }] } })).toBeNull();
    expect(parseAlertMutation({ data: { alert: null } })).toBeNull();
    expect(parseAlertMutation({ data: { alert: { ...workspace.data.alerts[0], id: ".." } } })).toBeNull();
  });

  it("treats absent scheduler and delivery capabilities as unconfirmed", () => {
    const capabilities = { ...workspace.data.capabilities, scheduler: undefined, delivery: undefined };
    const result = parseAlertWorkspace({ data: { ...workspace.data, capabilities } });
    expect(result?.capabilities.scheduler).toBe(false);
    expect(result?.capabilities.delivery).toBe(false);
    expect(result?.preferences[0].editable).toBe(false);
  });
});
