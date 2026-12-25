import { describe, expect, it, vi } from "vitest";
import { researchSourcesReady, retrieveResearchSources } from "../../src/research/sources.js";

function jsonResponse(value: unknown) {
  return new Response(JSON.stringify(value), { status: 200, headers: { "content-type": "application/json" } });
}

describe("Research source adapters", () => {
  it("keeps production research disabled until every source provider is currently approved", () => {
    expect(researchSourcesReady("test")).toBe(true);
    expect(researchSourcesReady("production")).toBe(false);
  });

  it("retrieves web, OpenAlex, and Crossref evidence with stable citations", async () => {
    const requestInits: RequestInit[] = [];
    const fetcher = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      requestInits.push(init ?? {});
      const url = new URL(input.toString());
      if (url.hostname === "en.wikipedia.org") return jsonResponse({ query: { pages: [{ title: "Evidence", fullurl: "https://en.wikipedia.org/wiki/Evidence", extract: "A short introductory source extract." }] } });
      if (url.hostname === "api.openalex.org") return jsonResponse({ results: [{
        id: "https://openalex.org/W123", doi: "https://doi.org/10.1234/example", title: "OpenAlex study", publication_year: 2024,
        abstract_inverted_index: { Evidence: [0], supports: [1], a: [2], conclusion: [3] }, authorships: [],
      }] });
      return jsonResponse({ message: { items: [{ DOI: "10.5678/crossref", title: ["Crossref study"], abstract: "<jats:p>Another research abstract.</jats:p>", publisher: "Journal", published: { "date-parts": [[2023, 2, 1]] } }] } });
    });

    const result = await retrieveResearchSources({
      question: "What does the evidence say about this research topic?",
      scope: { resourceTypes: ["web", "academic"], since: "2020-01-01", until: "2026-12-24" },
      depth: "standard", signal: new AbortController().signal, fetcher,
      openAlexApiKey: "openalex-test-key-1234567890",
      now: () => new Date("2026-12-24T16:00:00.000Z"),
    });

    expect(result.failedProviders).toEqual([]);
    expect(result.sources.map((source) => source.providerId)).toEqual(["wikipedia", "openalex", "crossref"]);
    expect(result.sources.every((source) => source.version.length === 64 && source.url.startsWith("https://"))).toBe(true);
    expect(result.sources[1]?.material).toBe("Evidence supports a conclusion");
    expect(result.sources[2]).toMatchObject({ title: "Crossref study", publisher: "Journal", publishedAt: "2023-01-01", material: "Another research abstract." });
    expect(fetcher).toHaveBeenCalledTimes(3);
    expect(fetcher.mock.calls.some(([input]) => new URL(String(input)).searchParams.get("api_key") === "openalex-test-key-1234567890")).toBe(true);
    expect(requestInits.every((init) => init.redirect === "manual")).toBe(true);
  });

  it("reports an unavailable source adapter without discarding successful retrievals", async () => {
    const fetcher = vi.fn(async (input: string | URL | Request) => {
      const url = new URL(input.toString());
      if (url.hostname === "api.crossref.org") throw new Error("offline");
      if (url.hostname === "api.openalex.org") return jsonResponse({ results: [{
        id: "https://openalex.org/W456", doi: "https://doi.org/10.9876/study", title: "Available study", publication_year: 2025,
        abstract_inverted_index: { Retrieved: [0], evidence: [1] }, authorships: [],
      }] });
      throw new Error("web search should not be requested");
    });
    const result = await retrieveResearchSources({
      question: "What does the research literature say about this topic?", scope: { resourceTypes: ["academic"] },
      depth: "quick", signal: new AbortController().signal, fetcher, openAlexApiKey: "openalex-test-key-1234567890",
    });
    expect(result.sources).toHaveLength(1);
    expect(result.failedProviders).toEqual(["crossref"]);
  });

  it("does not follow source API redirects or return unsafe Wikipedia URLs", async () => {
    const fetcher = vi.fn(async () => jsonResponse({ query: { pages: [{
      title: "Unsafe", fullurl: "https://attacker.example/redirect", extract: "Untrusted redirect result.",
    }] } }));
    const result = await retrieveResearchSources({
      question: "What is a safe research source for this subject?", scope: { resourceTypes: ["web"] },
      depth: "quick", signal: new AbortController().signal, fetcher,
    });
    expect(result.sources).toEqual([]);
    expect(result.failedProviders).toEqual([]);
  });
});
