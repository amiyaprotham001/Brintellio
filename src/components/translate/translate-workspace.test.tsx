import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TranslateWorkspace } from "./translate-workspace";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function httpResponse(body: unknown, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

function installFetch(implementation: (input: RequestInfo | URL, init?: RequestInit) => Promise<unknown>) {
  const fetchMock = vi.fn(implementation);
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

const capabilities = { data: {
  enabled: true,
  languages: [{ code: "en", label: "English" }, { code: "bn", label: "Bengali" }, { code: "fr", label: "French" }],
  autoDetect: true,
  simplificationStyles: [{ code: "plain", label: "Plain language" }, { code: "beginner", label: "Beginner" }],
  maxInputCharacters: 5000,
} };

describe("Translate workspace", () => {
  it("keeps source text available but does not invent translation when the provider is unavailable", async () => {
    const fetchMock = installFetch(async () => httpResponse({ error: {} }, 404));
    render(<TranslateWorkspace />);

    expect((await screen.findByRole("alert")).textContent).toContain("Translation capabilities are unavailable");
    await userEvent.type(screen.getByRole("textbox", { name: "Source text" }), "Original multilingual text.");
    expect((screen.getByRole("textbox", { name: "Source text" }) as HTMLTextAreaElement).value).toBe("Original multilingual text.");
    expect((screen.getByRole("button", { name: "Translate text" }) as HTMLButtonElement).disabled).toBe(true);
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === "POST")).toBe(false);
    expect(screen.getByRole("region", { name: "Translation result" }).textContent).toContain("only after a translation service is configured");
  });

  it("associates empty-input validation with the source text field", async () => {
    const user = userEvent.setup();
    installFetch(async () => httpResponse(capabilities));
    render(<TranslateWorkspace />);

    await user.click(await screen.findByRole("button", { name: "Translate text" }));
    const source = screen.getByRole("textbox", { name: "Source text" });
    expect(screen.getByRole("alert").textContent).toContain("Enter text");
    expect(source.getAttribute("aria-invalid")).toBe("true");
    expect(source.getAttribute("aria-describedby")).toBe(screen.getByRole("alert").id);
  });

  it("submits to the translation API, preserves original text, and displays returned output", async () => {
    const user = userEvent.setup();
    const fetchMock = installFetch(async (input, init) => {
      if (String(input) === "/api/v1/translate/capabilities") return httpResponse(capabilities);
      if (String(input) === "/api/v1/translate" && init?.method === "POST") return httpResponse({ data: { mode: "translate", output: "তথ্য খুঁজুন।", sourceLanguage: "en", targetLanguage: "bn" } });
      return httpResponse({}, 404);
    });
    render(<TranslateWorkspace />);

    await user.type(await screen.findByRole("textbox", { name: "Source text" }), "Discover the information that matters.");
    expect((screen.getByRole("combobox", { name: "Source language" }) as HTMLSelectElement).value).toBe("auto");
    await user.selectOptions(screen.getByRole("combobox", { name: "Target language" }), "bn");
    await user.click(screen.getByRole("button", { name: "Translate text" }));

    expect(await screen.findByText("তথ্য খুঁজুন।")).toBeDefined();
    expect(screen.getByRole("heading", { name: "Translation output" })).toBeDefined();
    expect(screen.getByText("Detected source: English · Target: Bengali")).toBeDefined();
    await user.click(screen.getByText("View original text submitted"));
    expect(screen.getAllByText("Discover the information that matters.")).toHaveLength(2);
    const post = fetchMock.mock.calls.find(([input, init]) => input === "/api/v1/translate" && init?.method === "POST");
    expect(JSON.parse(String(post?.[1]?.body))).toEqual({ text: "Discover the information that matters.", sourceLanguage: "auto", targetLanguage: "bn", mode: "translate" });
    expect(new Headers(post?.[1]?.headers).get("Idempotency-Key")).toBeTruthy();
  });

  it("does not show translation output when reported source language contradicts the request", async () => {
    const user = userEvent.setup();
    installFetch(async (input, init) => {
      if (String(input) === "/api/v1/translate/capabilities") return httpResponse(capabilities);
      if (String(input) === "/api/v1/translate" && init?.method === "POST") return httpResponse({ data: { mode: "translate", output: "Bonjour.", sourceLanguage: "fr", targetLanguage: "bn" } });
      return httpResponse({}, 404);
    });
    render(<TranslateWorkspace />);

    await user.type(await screen.findByRole("textbox", { name: "Source text" }), "Discover the information that matters.");
    await user.selectOptions(screen.getByRole("combobox", { name: "Source language" }), "en");
    await user.selectOptions(screen.getByRole("combobox", { name: "Target language" }), "bn");
    await user.click(screen.getByRole("button", { name: "Translate text" }));

    expect((await screen.findByRole("alert")).textContent).toContain("did not return a valid result");
    expect(screen.queryByText("Bonjour.")).toBeNull();
  });

  it("does not show simplified output when the returned style contradicts the request", async () => {
    const user = userEvent.setup();
    installFetch(async (input, init) => {
      if (String(input) === "/api/v1/translate/capabilities") return httpResponse(capabilities);
      if (String(input) === "/api/v1/translate" && init?.method === "POST") return httpResponse({ data: { mode: "simplify", output: "Simple wording.", sourceLanguage: "en", targetLanguage: "bn", style: "beginner" } });
      return httpResponse({}, 404);
    });
    render(<TranslateWorkspace />);

    await user.type(await screen.findByRole("textbox", { name: "Source text" }), "Complex wording.");
    await user.click(screen.getByRole("button", { name: "Simplify" }));
    await user.click(screen.getByRole("button", { name: "Simplify text" }));

    expect((await screen.findByRole("alert")).textContent).toContain("did not return a valid result");
    expect(screen.queryByText("Simple wording.")).toBeNull();
  });

  it("rejects completed asynchronous results whose metadata contradicts the request", async () => {
    const user = userEvent.setup();
    installFetch(async (input, init) => {
      if (String(input) === "/api/v1/translate/capabilities") return httpResponse(capabilities);
      if (String(input) === "/api/v1/translate" && init?.method === "POST") return httpResponse({ data: { taskId: "translation-mismatch", status: "queued" } }, 202);
      if (String(input) === "/api/v1/translate/translation-mismatch") return httpResponse({ data: { id: "translation-mismatch", status: "completed", result: { mode: "simplify", output: "Simple wording.", sourceLanguage: "en", targetLanguage: "bn", style: "beginner" } } });
      return httpResponse({}, 404);
    });
    render(<TranslateWorkspace />);

    await user.type(await screen.findByRole("textbox", { name: "Source text" }), "Complex wording.");
    await user.click(screen.getByRole("button", { name: "Simplify" }));
    await user.click(screen.getByRole("button", { name: "Simplify text" }));

    expect((await screen.findByRole("alert")).textContent).toContain("completed task returned metadata that did not match");
    expect(screen.queryByText("Simple wording.")).toBeNull();
  });

  it("uses a backend-advertised simplification style and distinguishes the result", async () => {
    const user = userEvent.setup();
    const fetchMock = installFetch(async (input, init) => {
      if (String(input) === "/api/v1/translate/capabilities") return httpResponse(capabilities);
      if (String(input) === "/api/v1/translate" && init?.method === "POST") return httpResponse({ data: { mode: "simplify", output: "Simple wording.", sourceLanguage: "en", targetLanguage: "en", style: "plain" } });
      return httpResponse({}, 404);
    });
    render(<TranslateWorkspace />);

    await user.type(await screen.findByRole("textbox", { name: "Source text" }), "Complex language can be difficult to understand.");
    await user.click(screen.getByRole("button", { name: "Simplify" }));
    await user.selectOptions(screen.getByRole("combobox", { name: "Target language" }), "en");
    await user.selectOptions(screen.getByRole("combobox", { name: "Simplification style" }), "plain");
    await user.click(screen.getByRole("button", { name: "Simplify text" }));

    expect(await screen.findByText("Simple wording.")).toBeDefined();
    expect(screen.getByRole("heading", { name: "Simplified content" })).toBeDefined();
    expect(screen.getByText(/Requested style: Plain language/)).toBeDefined();
    const post = fetchMock.mock.calls.find(([input, init]) => input === "/api/v1/translate" && init?.method === "POST");
    expect(JSON.parse(String(post?.[1]?.body))).toMatchObject({ mode: "simplify", targetLanguage: "en", style: "plain" });
  });

  it("disables translation without a configured language pair while allowing supported simplification", async () => {
    const user = userEvent.setup();
    const singleLanguage = { data: { ...capabilities.data, autoDetect: false, languages: [capabilities.data.languages[0]] } };
    const fetchMock = installFetch(async (input, init) => {
      if (String(input) === "/api/v1/translate/capabilities") return httpResponse(singleLanguage);
      if (String(input) === "/api/v1/translate" && init?.method === "POST") return httpResponse({ data: { mode: "simplify", output: "Clear text.", sourceLanguage: "en", targetLanguage: "en", style: "plain" } });
      return httpResponse({}, 404);
    });
    render(<TranslateWorkspace />);

    expect(await screen.findByText(/Translation is unavailable with these capabilities/)).toBeDefined();
    expect((screen.getByRole("button", { name: "Translate" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Translate text" }) as HTMLButtonElement).disabled).toBe(true);
    await user.click(screen.getByRole("button", { name: "Simplify" }));
    await user.type(screen.getByRole("textbox", { name: "Source text" }), "Text that the service can simplify.");
    await user.click(screen.getByRole("button", { name: "Simplify text" }));

    expect(await screen.findByText("Clear text.")).toBeDefined();
    const post = fetchMock.mock.calls.find(([input, init]) => input === "/api/v1/translate" && init?.method === "POST");
    expect(JSON.parse(String(post?.[1]?.body))).toMatchObject({ mode: "simplify", sourceLanguage: "en", targetLanguage: "en" });
  });

  it("polls accepted work and only displays the service's completed result", async () => {
    const user = userEvent.setup();
    const fetchMock = installFetch(async (input, init) => {
      if (String(input) === "/api/v1/translate/capabilities") return httpResponse(capabilities);
      if (String(input) === "/api/v1/translate" && init?.method === "POST") return httpResponse({ data: { taskId: "translation-1", status: "queued" } }, 202);
      if (String(input) === "/api/v1/translate/translation-1") return httpResponse({ data: { id: "translation-1", status: "completed", result: { mode: "translate", output: "Bonjour.", sourceLanguage: "en", targetLanguage: "fr" } } });
      return httpResponse({}, 404);
    });
    render(<TranslateWorkspace />);

    await user.type(await screen.findByRole("textbox", { name: "Source text" }), "Good morning.");
    await user.selectOptions(screen.getByRole("combobox", { name: "Target language" }), "fr");
    await user.click(screen.getByRole("button", { name: "Translate text" }));

    expect(await screen.findByText("Bonjour.")).toBeDefined();
    expect(fetchMock.mock.calls.some(([input]) => input === "/api/v1/translate/translation-1")).toBe(true);
  });

  it("preserves an accepted task after session expiry and retries its status without resubmitting", async () => {
    const user = userEvent.setup();
    let statusAttempts = 0;
    const fetchMock = installFetch(async (input, init) => {
      const url = String(input);
      if (url === "/api/v1/translate/capabilities") return httpResponse(capabilities);
      if (url === "/api/v1/translate" && init?.method === "POST") return httpResponse({ data: { taskId: "translation-session", status: "queued" } }, 202);
      if (url === "/api/v1/translate/translation-session") {
        statusAttempts += 1;
        if (statusAttempts === 1) return httpResponse({}, 401);
        return httpResponse({ data: { id: "translation-session", status: "completed", result: { mode: "translate", output: "Bonjour encore.", sourceLanguage: "en", targetLanguage: "fr" } } });
      }
      return httpResponse({}, 404);
    });
    render(<TranslateWorkspace />);

    await user.type(await screen.findByRole("textbox", { name: "Source text" }), "Good morning.");
    await user.selectOptions(screen.getByRole("combobox", { name: "Target language" }), "fr");
    await user.click(screen.getByRole("button", { name: "Translate text" }));
    expect((await screen.findByRole("alert")).textContent).toContain("session expired");
    expect(screen.getByRole("button", { name: "Retry task status" })).toBeDefined();
    expect(screen.queryByRole("status", { name: "Waiting for the translation service..." })).toBeNull();
    expect((screen.getByRole("textbox", { name: "Source text" }) as HTMLTextAreaElement).value).toBe("Good morning.");

    await user.click(screen.getByRole("button", { name: "Retry task status" }));
    expect(await screen.findByText("Bonjour encore.")).toBeDefined();
    expect(fetchMock.mock.calls.filter(([input, init]) => String(input) === "/api/v1/translate" && init?.method === "POST")).toHaveLength(1);
    expect(statusAttempts).toBe(2);
  });

  it("clears content and resets selections", async () => {
    const user = userEvent.setup();
    installFetch(async () => httpResponse(capabilities));
    render(<TranslateWorkspace />);

    await user.type(await screen.findByRole("textbox", { name: "Source text" }), "Text to clear.");
    await user.selectOptions(screen.getByRole("combobox", { name: "Target language" }), "fr");
    await user.click(screen.getByRole("button", { name: "Clear" }));
    expect((screen.getByRole("textbox", { name: "Source text" }) as HTMLTextAreaElement).value).toBe("");
    await user.click(screen.getByRole("button", { name: "Reset" }));
    await waitFor(() => expect((screen.getByRole("combobox", { name: "Target language" }) as HTMLSelectElement).value).toBe("bn"));
  });
});
