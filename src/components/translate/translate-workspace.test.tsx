import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { logicalApiPathFetch } from "@/lib/api/test-fetch";
import { TranslateWorkspace } from "./translate-workspace";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function httpResponse(body: unknown, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

function installFetch(implementation: (input: RequestInfo | URL, init?: RequestInit) => Promise<unknown>, historyBody: unknown = { data: [], page: { nextCursor: null } }) {
  const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    if (String(input) === "/api/v1/translate" && (!init?.method || init.method === "GET")) {
      return Promise.resolve(httpResponse(historyBody));
    }
    return implementation(input, init);
  });
  vi.stubGlobal("fetch", logicalApiPathFetch(fetchMock));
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

  it("retains an oversized pasted draft, associates validation, and submits only after correction", async () => {
    const user = userEvent.setup();
    const fetchMock = installFetch(async (input) => String(input) === "/api/v1/translate/capabilities"
      ? httpResponse({ data: { ...capabilities.data, maxInputCharacters: 5 } })
      : httpResponse({ data: { mode: "translate", output: "Salut", targetLanguage: "bn" } }));
    render(<TranslateWorkspace />);
    await screen.findByRole("combobox", { name: "Source language" });
    await waitFor(() => expect((screen.getByRole("button", { name: "Translate text" }) as HTMLButtonElement).disabled).toBe(false));
    const source = screen.getByRole("textbox", { name: "Source text" }) as HTMLTextAreaElement;
    await user.click(source);
    await user.paste("abcdef");
    expect(source.value).toBe("abcdef");
    expect(source.hasAttribute("maxlength")).toBe(false);
    expect(source.getAttribute("aria-invalid")).toBe("true");
    expect(source.getAttribute("aria-describedby")).toBe(screen.getByRole("alert").id);
    expect(screen.getByRole("alert").textContent).toContain("5 characters or fewer");
    await user.click(screen.getByRole("button", { name: "Translate text" }));
    expect(source.value).toBe("abcdef");
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === "POST")).toBe(false);
    fireEvent.change(source, { target: { value: "abcde" } });
    expect(source.getAttribute("aria-invalid")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Translate text" }));
    expect(await screen.findByText("Salut")).toBeDefined();
  });

  it.each(["direct", "accepted", "polled"])("announces %s completion in an existing live region", async (kind) => {
    const user = userEvent.setup();
    const result = { mode: "translate", output: "Bonjour.", targetLanguage: "bn" };
    installFetch(async (input, init) => {
      if (String(input) === "/api/v1/translate/capabilities") return httpResponse(capabilities);
      if (init?.method === "POST") return kind === "direct" ? httpResponse({ data: result }) : httpResponse({ data: { id: "task-1", status: kind === "accepted" ? "completed" : "queued", ...(kind === "accepted" ? { result } : {}) } }, 202);
      return httpResponse({ data: { id: "task-1", status: "completed", result } });
    });
    render(<TranslateWorkspace />);
    await waitFor(() => expect((screen.getByRole("button", { name: "Translate text" }) as HTMLButtonElement).disabled).toBe(false));
    const liveRegion = screen.getByRole("status");
    expect(liveRegion.textContent).toBe("");
    expect(liveRegion.getAttribute("aria-atomic")).toBe("true");
    fireEvent.change(screen.getByRole("textbox", { name: "Source text" }), { target: { value: "Hello" } });
    await user.click(screen.getByRole("button", { name: "Translate text" }));
    await screen.findByText("Bonjour.");
    expect(liveRegion.textContent).toBe("Translation complete.");
    expect(screen.getByRole("status")).toBe(liveRegion);
    fireEvent.change(screen.getByRole("textbox", { name: "Source text" }), { target: { value: "Hello again" } });
    expect(liveRegion.textContent).toBe("");
  });

  it.each(["direct", "polled"])("does not display %s output with malformed optional metadata", async (kind) => {
    const user = userEvent.setup();
    const result = { mode: "translate", output: "Invalid output", targetLanguage: "bn", sourceLanguage: 123 };
    installFetch(async (input, init) => {
      if (String(input) === "/api/v1/translate/capabilities") return httpResponse(capabilities);
      if (init?.method === "POST") return kind === "direct" ? httpResponse({ data: result }) : httpResponse({ data: { id: "task-1", status: "queued" } }, 202);
      return httpResponse({ data: { id: "task-1", status: "completed", result } });
    });
    render(<TranslateWorkspace />);
    await waitFor(() => expect((screen.getByRole("button", { name: "Translate text" }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.change(screen.getByRole("textbox", { name: "Source text" }), { target: { value: "Hello" } });
    await user.click(screen.getByRole("button", { name: "Translate text" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/valid result|unreadable task status/);
    expect(screen.queryByText("Invalid output")).toBeNull();
  });

  it.each(["network", "json"])("does not expose unexpected %s submission errors", async (kind) => {
    const user = userEvent.setup();
    installFetch(async (input) => {
      if (String(input) === "/api/v1/translate/capabilities") return httpResponse(capabilities);
      if (kind === "network") throw new Error("secret provider diagnostic");
      return { ok: true, status: 200, json: async () => { throw new Error("secret provider diagnostic"); } };
    });
    render(<TranslateWorkspace />);
    await waitFor(() => expect((screen.getByRole("button", { name: "Translate text" }) as HTMLButtonElement).disabled).toBe(false));
    const source = screen.getByRole("textbox", { name: "Source text" }) as HTMLTextAreaElement;
    fireEvent.change(source, { target: { value: "Keep this draft" } });
    await user.click(screen.getByRole("button", { name: "Translate text" }));
    expect((await screen.findByRole("alert")).textContent).toContain("could not complete this request");
    expect(screen.queryByText(/secret provider diagnostic/)).toBeNull();
    expect(source.value).toBe("Keep this draft");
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
    expect(screen.getByRole("status").textContent).toBe("Simplification complete.");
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

  it("preserves and labels the previous result when a multilingual draft changes or a request is rate limited", async () => {
    const user = userEvent.setup();
    let posts = 0;
    installFetch(async (input, init) => {
      if (String(input) === "/api/v1/translate/capabilities") return httpResponse(capabilities);
      if (String(input) === "/api/v1/translate" && init?.method === "POST") {
        posts += 1;
        return posts === 1 ? httpResponse({ data: { mode: "translate", output: "Bonjour.", sourceLanguage: "en", targetLanguage: "fr" } }) : httpResponse({}, 429);
      }
      return httpResponse({}, 404);
    });
    render(<TranslateWorkspace />);

    const source = await screen.findByRole("textbox", { name: "Source text" });
    await waitFor(() => expect((screen.getByRole("button", { name: "Translate text" }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.change(source, { target: { value: "Good morning." } });
    await user.selectOptions(screen.getByRole("combobox", { name: "Target language" }), "fr");
    await user.click(screen.getByRole("button", { name: "Translate text" }));
    expect(await screen.findByText("Bonjour.")).toBeDefined();

    const multilingual = "বাংলা العربية 日本語 ".repeat(100);
    fireEvent.change(source, { target: { value: multilingual } });
    expect((source as HTMLTextAreaElement).value).toBe(multilingual);
    expect(screen.getByText(/Previous result: it may not reflect/)).toBeDefined();
    expect(screen.getByText("Bonjour.")).toBeDefined();
    await user.click(screen.getByRole("button", { name: "Translate text" }));
    expect((await screen.findByRole("alert")).textContent).toContain("rate or usage limit");
    expect((source as HTMLTextAreaElement).value).toBe(multilingual);
    expect(screen.getByText("Bonjour.")).toBeDefined();
    expect(screen.getByText(/Download is not available here/)).toBeDefined();
    await user.click(screen.getByRole("button", { name: "Clear" }));
    expect(screen.queryByText("Bonjour.")).toBeNull();
  });

  it("explains a provider outage without losing the draft", async () => {
    const user = userEvent.setup();
    installFetch(async (input) => String(input) === "/api/v1/translate/capabilities" ? httpResponse(capabilities) : httpResponse({}, 503));
    render(<TranslateWorkspace />);
    const source = await screen.findByRole("textbox", { name: "Source text" });
    await waitFor(() => expect((screen.getByRole("button", { name: "Translate text" }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.change(source, { target: { value: "Keep this draft." } });
    await user.click(screen.getByRole("button", { name: "Translate text" }));
    expect((await screen.findByRole("alert")).textContent).toContain("provider is unavailable");
    expect((source as HTMLTextAreaElement).value).toBe("Keep this draft.");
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

  it("shows owner-scoped recent translation history from the API", async () => {
    installFetch(async (input) => String(input) === "/api/v1/translate/capabilities" ? httpResponse(capabilities) : httpResponse({}),
      { data: [{ id: "history-task", status: "completed", text: "Saved source text", mode: "translate", createdAt: "2026-12-25T12:00:00Z" }], page: { nextCursor: null } });
    render(<TranslateWorkspace />);
    expect(await screen.findByRole("heading", { name: "Recent translations" })).toBeDefined();
    expect(await screen.findByText("Saved source text")).toBeDefined();
    expect(screen.getByText("completed", { selector: "span" })).toBeDefined();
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
