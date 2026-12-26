import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { logicalApiPathFetch } from "@/lib/api/test-fetch";
import { AlertsWorkspace } from "./alerts-workspace";

beforeEach(() => {
  class TestResizeObserver implements ResizeObserver {
    constructor() {}
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  vi.stubGlobal("ResizeObserver", TestResizeObserver);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function httpResponse(body: unknown, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

function installFetch(implementation: (input: RequestInfo | URL, init?: RequestInit) => Promise<unknown>) {
  const fetchMock = vi.fn(implementation);
  vi.stubGlobal("fetch", logicalApiPathFetch(fetchMock));
  return fetchMock;
}

const initialAlert = {
  id: "alert-1",
  name: "Transit watch",
  status: "active",
  topic: "Public transit",
  keywords: ["funding"],
  sourceIds: ["source-a"],
  scheduleId: "daily" as string | null,
  nextRunAt: "2026-10-20T14:30:00Z" as string | null,
  actions: { edit: true, pause: true, resume: false, delete: true },
  history: [{ id: "event-1", occurredAt: "2026-10-19T10:00:00Z", message: "A matching report was received." }],
};

function workspaceResponse(alerts = [initialAlert]) {
  return { data: {
    alerts,
    capabilities: { create: true, topic: true, keywords: true, sourceFilters: [{ id: "source-a", label: "Agency sources" }], schedules: [{ id: "daily", label: "Daily" }], history: true, notificationPreferences: true, scheduler: true, delivery: true, configurationOnly: false },
    preferences: [{ id: "email", label: "Email notifications", enabled: true, editable: true }, { id: "inApp", label: "In-app notifications", enabled: true, editable: false }],
  } };
}

describe("Alerts workspace", () => {
  it("shows no controls or fictional status when the monitoring service is unavailable", async () => {
    const fetchMock = installFetch(async () => httpResponse({ error: {} }, 404));
    render(<AlertsWorkspace />);

    expect(screen.getByRole("status").textContent).toContain("Loading backend monitoring configuration");
    expect((await screen.findByRole("alert")).textContent).toContain("monitoring service is not connected");
    expect(screen.queryByRole("button", { name: "Create alert" })).toBeNull();
    expect(screen.queryByText("Active")).toBeNull();
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/alerts", expect.objectContaining({ headers: expect.objectContaining({ Accept: "application/json" }) }));
  });

  it("shows the service-backed empty state when no alerts are returned", async () => {
    installFetch(async () => httpResponse(workspaceResponse([])));
    render(<AlertsWorkspace />);

    expect(await screen.findByRole("heading", { name: "No alerts returned" })).toBeDefined();
    expect(screen.getByText(/does not imply that unreported monitoring is running/)).toBeDefined();
  });

  it("distinguishes a permission denial from an empty alert list", async () => {
    installFetch(async () => httpResponse({}, 403));
    render(<AlertsWorkspace />);
    expect((await screen.findByRole("alert")).textContent).toContain("not authorized");
    expect(screen.queryByText("No alerts returned")).toBeNull();
  });

  it("creates an alert using only backend-supplied source and schedule options", async () => {
    const user = userEvent.setup();
    const created = { ...initialAlert, id: "alert-new", name: "Coastal watch", topic: "Coastal flooding", keywords: ["surge", "flood"], status: "active" };
    const fetchMock = installFetch(async (input, init) => {
      if (String(input) === "/api/v1/alerts" && init?.method === "POST") return httpResponse({ data: { alert: created } }, 201);
      return httpResponse(workspaceResponse());
    });
    render(<AlertsWorkspace />);

    await screen.findByRole("heading", { name: "Transit watch" });
    await user.click(screen.getByRole("button", { name: "Create alert" }));
    await user.type(screen.getByRole("textbox", { name: "Alert name" }), "Coastal watch");
    await user.type(screen.getByRole("textbox", { name: "Monitoring topic" }), "Coastal flooding");
    await user.type(screen.getByRole("textbox", { name: "Alert keywords" }), "surge, flood");
    await user.click(screen.getByRole("checkbox", { name: "Agency sources" }));
    await user.selectOptions(screen.getByRole("combobox", { name: "Alert frequency" }), "daily");
    await user.click(screen.getByRole("button", { name: "Create alert" }));

    expect(await screen.findByRole("heading", { name: "Coastal watch" })).toBeDefined();
    const createCall = fetchMock.mock.calls.find(([, init]) => init?.method === "POST");
    expect(JSON.parse(String(createCall?.[1]?.body))).toEqual({ name: "Coastal watch", topic: "Coastal flooding", keywords: ["surge", "flood"], sourceIds: ["source-a"], scheduleId: "daily", timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone });
  });

  it("does not infer a monitoring schedule when none is advertised", async () => {
    const body = workspaceResponse([]);
    body.data.capabilities.keywords = false;
    body.data.capabilities.sourceFilters = [];
    body.data.capabilities.schedules = [];
    const fetchMock = installFetch(async (input, init) => {
      if (String(input) === "/api/v1/alerts" && init?.method === "POST") return httpResponse({ data: { alert: { ...initialAlert, scheduleId: null, name: "Coastal watch" } } }, 201);
      return httpResponse(body);
    });
    render(<AlertsWorkspace />);

    expect((await screen.findByText(/Alert creation is unavailable/)).textContent).toContain("supported frequency");
    expect(screen.queryByRole("button", { name: "Create alert" })).toBeNull();
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === "POST")).toBe(false);
  });

  it("allows managing a paused configuration without enabling monitoring or delivery", async () => {
    const pausedAlert = { ...initialAlert, status: "paused", scheduleId: null, nextRunAt: null, actions: { edit: true, pause: false, resume: false, delete: true }, history: [] };
    const body = workspaceResponse([pausedAlert]);
    body.data.capabilities.scheduler = false;
    body.data.capabilities.delivery = false;
    body.data.capabilities.configurationOnly = true;
    const fetchMock = installFetch(async () => httpResponse(body));
    render(<AlertsWorkspace />);
    const card = await screen.findByRole("article", { name: /Transit watch/ });
    expect((within(card).getByRole("button", { name: "Edit" }) as HTMLButtonElement).disabled).toBe(false);
    expect((screen.getByRole("checkbox", { name: /Email notifications/ }) as HTMLInputElement).disabled).toBe(true);
    expect(screen.getByText(/Delivery service availability has not been confirmed/)).toBeDefined();
    expect(screen.getByText(/No source polling, scheduler, or notification delivery is active/)).toBeDefined();
    expect(fetchMock.mock.calls.every(([, init]) => !init?.method)).toBe(true);
  });

  it("saves a real alert rule only as paused configuration when there is no scheduler", async () => {
    const user = userEvent.setup();
    const body = workspaceResponse([]);
    body.data.capabilities.scheduler = false;
    body.data.capabilities.configurationOnly = true;
    body.data.capabilities.sourceFilters = [];
    body.data.capabilities.schedules = [];
    const created = { ...initialAlert, id: "alert-paused", name: "Coastal watch", topic: "Coastal flooding", status: "paused", keywords: ["surge"], sourceIds: [], scheduleId: null, nextRunAt: null, actions: { edit: true, pause: false, resume: false, delete: true }, history: [] };
    const fetchMock = installFetch(async (input, init) => init?.method === "POST"
      ? httpResponse({ data: { alert: created } }, 201)
      : httpResponse(body));
    render(<AlertsWorkspace />);

    await user.click((await screen.findAllByRole("button", { name: "Create alert" }))[0]!);
    expect(screen.getByText(/saves a paused alert configuration only/)).toBeDefined();
    await user.type(screen.getByRole("textbox", { name: "Alert name" }), "Coastal watch");
    await user.type(screen.getByRole("textbox", { name: "Monitoring topic" }), "Coastal flooding");
    await user.type(screen.getByRole("textbox", { name: "Alert keywords" }), "surge");
    await user.click(screen.getByRole("button", { name: "Save paused alert" }));

    expect(await screen.findByRole("heading", { name: "Coastal watch" })).toBeDefined();
    const createCall = fetchMock.mock.calls.find(([, init]) => init?.method === "POST");
    expect(JSON.parse(String(createCall?.[1]?.body))).toEqual({ name: "Coastal watch", topic: "Coastal flooding", keywords: ["surge"] });
  });

  it("displays the service-provided schedule time zone", async () => {
    const body = workspaceResponse([{ ...initialAlert, timeZone: "Asia/Dhaka" } as typeof initialAlert]);
    installFetch(async () => httpResponse(body));
    render(<AlertsWorkspace />);
    expect(await screen.findByText("Schedule time zone: Asia/Dhaka")).toBeDefined();
    expect(screen.getByText(/Next scheduled check reported by service \(local time\)/).textContent).toContain(Intl.DateTimeFormat().resolvedOptions().timeZone);
  });

  it("validates alert fields and saves changes only after backend confirmation", async () => {
    const user = userEvent.setup();
    let current = initialAlert;
    const fetchMock = installFetch(async (input, init) => {
      if (String(input) === "/api/v1/alerts/alert-1" && init?.method === "PATCH") {
        const body = JSON.parse(String(init.body));
        current = { ...current, ...body, actions: current.actions };
        return httpResponse({ data: { alert: current } });
      }
      return httpResponse(workspaceResponse([current]));
    });
    render(<AlertsWorkspace />);

    await user.click(await screen.findByRole("button", { name: "Edit" }));
    await user.clear(screen.getByRole("textbox", { name: "Alert name" }));
    await user.click(screen.getByRole("button", { name: "Save alert" }));
    expect(screen.getByRole("alert").textContent).toContain("Enter an alert name");
    expect(screen.getByRole("textbox", { name: "Alert name" }).getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByRole("textbox", { name: "Alert name" }).getAttribute("aria-describedby")).toBe(screen.getByRole("alert").id);
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === "PATCH")).toBe(false);

    await user.type(screen.getByRole("textbox", { name: "Alert name" }), "Transit funding watch");
    await user.click(screen.getByRole("button", { name: "Save alert" }));
    expect(await screen.findByRole("heading", { name: "Transit funding watch" })).toBeDefined();
    const patch = fetchMock.mock.calls.find(([, init]) => init?.method === "PATCH");
    expect(JSON.parse(String(patch?.[1]?.body))).toEqual({ name: "Transit funding watch", topic: "Public transit", keywords: ["funding"], sourceIds: ["source-a"], scheduleId: "daily", timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone });
  });

  it("lets users remove a source filter no longer advertised by the backend", async () => {
    const user = userEvent.setup();
    let current = { ...initialAlert, sourceIds: ["retired-source"] };
    const getWorkspace = () => {
      const response = workspaceResponse([current]);
      response.data.capabilities.sourceFilters = [{ id: "source-a", label: "Agency sources" }];
      return response;
    };
    const fetchMock = installFetch(async (input, init) => {
      if (String(input) === "/api/v1/alerts/alert-1" && init?.method === "PATCH") {
        current = { ...current, ...JSON.parse(String(init.body)) };
        return httpResponse({ data: { alert: current } });
      }
      return httpResponse(getWorkspace());
    });
    render(<AlertsWorkspace />);

    await user.click(await screen.findByRole("button", { name: "Edit" }));
    await user.click(screen.getByRole("checkbox", { name: "Unavailable source filter retired-source (remove)" }));
    await user.click(screen.getByRole("button", { name: "Save alert" }));

    const patch = fetchMock.mock.calls.find(([, init]) => init?.method === "PATCH");
    expect(JSON.parse(String(patch?.[1]?.body))).toMatchObject({ sourceIds: [] });
    expect(await screen.findByRole("heading", { name: "Transit watch" })).toBeDefined();
  });

  it("pauses, resumes, and deletes only after service confirmation and shows returned history", async () => {
    const user = userEvent.setup();
    let current = initialAlert;
    const fetchMock = installFetch(async (input, init) => {
      if (String(input) === "/api/v1/alerts/alert-1" && init?.method === "PATCH") {
        const body = JSON.parse(String(init.body));
        current = body.status === "paused"
          ? { ...current, status: "paused", actions: { edit: true, pause: false, resume: true, delete: true } }
          : { ...current, status: "active", actions: { edit: true, pause: true, resume: false, delete: true } };
        return httpResponse({ data: { alert: current } });
      }
      if (String(input) === "/api/v1/alerts/alert-1" && init?.method === "DELETE") return httpResponse(null, 204);
      return httpResponse(workspaceResponse([current]));
    });
    render(<AlertsWorkspace />);

    const card = await screen.findByRole("article", { name: /Transit watch/ });
    expect(within(card).getByText(/Next scheduled check reported by service \(local time\)/)).toBeDefined();
    expect(screen.getByRole("region", { name: "Alert history" }).textContent).toContain("A matching report was received.");
    await user.click(within(card).getByRole("button", { name: "Pause" }));
    expect(await within(card).findByText("paused")).toBeDefined();
    await user.click(within(card).getByRole("button", { name: "Resume" }));
    expect(await within(card).findByText("active")).toBeDefined();
    await user.click(within(card).getByRole("button", { name: "Delete" }));
    expect(await screen.findByRole("dialog")).toBeDefined();
    await user.click(screen.getByRole("button", { name: "Delete alert" }));
    await waitFor(() => expect(screen.queryByRole("article", { name: /Transit watch/ })).toBeNull());
    expect(fetchMock.mock.calls.filter(([, init]) => init?.method === "PATCH")).toHaveLength(2);
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === "DELETE")).toBe(true);
  });

  it("saves editable backend-provided notification preferences and leaves managed channels disabled", async () => {
    const user = userEvent.setup();
    let preferences = workspaceResponse().data.preferences;
    const fetchMock = installFetch(async (input, init) => {
      if (String(input) === "/api/v1/alerts/preferences" && init?.method === "PATCH") {
        const payload = JSON.parse(String(init.body)) as { preferences: Array<{ id: string; enabled: boolean }> };
        preferences = preferences.map((item) => ({ ...item, enabled: payload.preferences.find((candidate) => candidate.id === item.id)?.enabled ?? item.enabled }));
        return httpResponse({ data: { preferences } });
      }
      return httpResponse({ ...workspaceResponse(), data: { ...workspaceResponse().data, preferences } });
    });
    render(<AlertsWorkspace />);

    const email = await screen.findByRole("checkbox", { name: /Email notifications/ });
    const inApp = screen.getByRole("checkbox", { name: /In-app notifications/ });
    expect((inApp as HTMLInputElement).disabled).toBe(true);
    await user.click(email);
    await user.click(screen.getByRole("button", { name: "Save notification preferences" }));
    expect((await screen.findByRole("status")).textContent).toContain("Notification preferences were saved by the service.");
    const call = fetchMock.mock.calls.find(([input]) => input === "/api/v1/alerts/preferences");
    expect(JSON.parse(String(call?.[1]?.body))).toEqual({ preferences: [{ id: "email", enabled: false }, { id: "inApp", enabled: true }] });
  });

  it("does not treat an accepted creation as a saved alert", async () => {
    const user = userEvent.setup();
    installFetch(async (_input, init) => init?.method === "POST"
      ? httpResponse({ data: { alert: { ...initialAlert, id: "alert-new", name: "Unconfirmed alert" } } }, 202)
      : httpResponse(workspaceResponse([])));
    render(<AlertsWorkspace />);
    await user.click((await screen.findAllByRole("button", { name: "Create alert" }))[0]);
    await user.type(screen.getByRole("textbox", { name: "Alert name" }), "Unconfirmed alert");
    await user.type(screen.getByRole("textbox", { name: "Monitoring topic" }), "Transit");
    await user.selectOptions(screen.getByRole("combobox", { name: "Alert frequency" }), "daily");
    await user.click(screen.getByRole("button", { name: "Create alert" }));
    expect((await screen.findByRole("alert")).textContent).toContain("did not confirm");
    expect(screen.queryByRole("heading", { name: "Unconfirmed alert" })).toBeNull();
    expect((screen.getByRole("textbox", { name: "Alert name" }) as HTMLInputElement).value).toBe("Unconfirmed alert");
    expect((screen.getByRole("button", { name: "Create alert" }) as HTMLButtonElement).disabled).toBe(true);
    await user.click(screen.getByRole("button", { name: "Refresh monitoring configuration" }));
    await waitFor(() => expect((screen.getByRole("button", { name: "Create alert" }) as HTMLButtonElement).disabled).toBe(false));
    expect((screen.getByRole("textbox", { name: "Alert name" }) as HTMLInputElement).value).toBe("Unconfirmed alert");
  });

  it("does not confirm a contradictory alert status or preference response", async () => {
    const user = userEvent.setup();
    installFetch(async (input, init) => {
      if (String(input) === "/api/v1/alerts/alert-1" && init?.method === "PATCH") return httpResponse({ data: { alert: initialAlert } });
      if (String(input) === "/api/v1/alerts/preferences" && init?.method === "PATCH") return httpResponse({ data: { preferences: workspaceResponse().data.preferences } });
      return httpResponse(workspaceResponse());
    });
    render(<AlertsWorkspace />);
    const card = await screen.findByRole("article", { name: /Transit watch/ });
    await user.click(within(card).getByRole("button", { name: "Pause" }));
    expect((await within(card).findByRole("alert")).textContent).toContain("did not confirm");
    expect(within(card).getByText("active")).toBeDefined();
    await user.click(screen.getByRole("checkbox", { name: /Email notifications/ }));
    await user.click(screen.getByRole("button", { name: "Save notification preferences" }));
    expect(await screen.findByText(/did not confirm saved notification preferences/)).toBeDefined();
    expect(screen.queryByText("Notification preferences were saved by the service.")).toBeNull();
    expect((screen.getByRole("checkbox", { name: /Email notifications/ }) as HTMLInputElement).checked).toBe(false);
  });
});
