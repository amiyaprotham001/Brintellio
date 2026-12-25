import { describe, expect, it } from "vitest";
import { parseVerificationHistory, parseVerificationTask, verificationTaskUrl } from "./contracts";

describe("verification contracts", () => {
  it("parses assessment, evidence, quality, and only linked HTTPS sources", () => {
    const result = parseVerificationTask({ data: {
      id: "verify-1",
      claim: "A returned claim from the service.",
      status: "completed_with_limitations",
      result: {
        assessment: "mixed",
        confidence: "moderate",
        confidenceMethod: "Two independent source families were cited.",
        summary: "Evidence is mixed and does not establish certainty.",
        evidence: [
          { kind: "supporting", statement: "A source supports part of the claim.", quality: "Primary source", sourceIds: ["source-1"] },
          { kind: "conflicting", statement: "Another source disagrees.", sourceIds: ["missing", "source-1"] },
          { kind: "insufficient", statement: "The time period is not covered." },
        ],
        sources: [
          { id: "source-1", title: "Agency report", url: "https://agency.example/report", publishedAt: "2026-01-03T00:00:00Z", quality: "Primary", qualityMethod: "Original dataset" },
          { id: "source-2", title: "Unsafe source", url: "javascript:alert(1)" },
        ],
        uncertainty: ["Coverage is incomplete."],
        limitations: ["Only the returned sources were assessed."],
      },
    } });

    expect(result?.assessment).toBe("mixed");
    expect(result?.confidence).toBe("moderate");
    expect(result?.confidenceMethod).toBe("Two independent source families were cited.");
    expect(result?.evidence.map(({ kind }) => kind)).toEqual(["supporting", "conflicting", "insufficient"]);
    expect(result?.evidence[1].sourceIds).toEqual(["source-1"]);
    expect(result?.unlinkedReferenceCount).toBe(1);
    expect(result?.sources).toHaveLength(1);
    expect(result?.sources[0].qualityMethod).toBe("Original dataset");
    expect(result?.uncertainty).toEqual(["Coverage is incomplete."]);
  });

  it("does not invent an assessment when one is absent or unknown", () => {
    const result = parseVerificationTask({ id: "verify-2", claim: "Returned claim", status: "completed", assessment: "certain" });
    expect(result?.assessment).toBeNull();
  });

  it("distinguishes incomplete collections and unresolved references from empty ones", () => {
    const result = parseVerificationTask({ id: "task", claim: "A claim", status: "completed", result: {
      evidence: [
        { kind: "supporting", statement: "A statement", sourceIds: ["duplicate", "missing", 42, "safe"] },
        { kind: "unrecognized", statement: "Not classified" },
      ],
      sources: [
        { id: "duplicate", title: "First", url: "https://example.com/a" },
        { id: "duplicate", title: "Second", url: "https://example.com/b" },
        { id: "unsafe", title: "Unsafe", url: "https://user:pass@example.com/" },
        { id: "safe", title: "Original", url: "https://EXAMPLE.com:443/a?x=1#part" },
      ],
    } });
    expect(result?.evidenceIncomplete).toBe(true);
    expect(result?.sourcesIncomplete).toBe(true);
    expect(result?.evidence[0].sourceIds).toEqual(["safe"]);
    expect(result?.evidence[0].unresolvedReferenceCount).toBe(2);
    expect(result?.evidence[0].referencesIncomplete).toBe(true);
    expect(result?.sources[0].url).toBe("https://EXAMPLE.com:443/a?x=1#part");
    expect(parseVerificationTask({ id: "task", claim: "A claim", status: "completed", evidence: [], sources: [] })?.evidenceIncomplete).toBe(false);
    expect(parseVerificationTask({ id: "task", claim: "A claim", status: "completed" })?.sourcesIncomplete).toBe(true);
  });

  it("rejects malformed task status and returns only valid history entries", () => {
    expect(parseVerificationTask({ id: "verify-3", claim: "Claim", status: "true" })).toBeNull();
    const history = parseVerificationHistory({ data: { items: [
      { id: "verify-4", claim: "A historical claim", status: "completed", createdAt: "2026-04-02T10:00:00Z" },
      { id: "bad", claim: "Invalid date", status: "completed", createdAt: "yesterday" },
    ] }, page: { nextCursor: null } });
    expect(history?.items).toHaveLength(1);
    expect(history?.incomplete).toBe(true);
    expect(parseVerificationTask({ id: "..", claim: "Claim", status: "completed" })).toBeNull();
    expect(parseVerificationTask({ id: "bad\nidentifier", claim: "Claim", status: "completed" })).toBeNull();
    expect(parseVerificationTask({ id: "x".repeat(201), claim: "Claim", status: "completed" })).toBeNull();
    expect(verificationTaskUrl("id/with space")).toBe("/api/v1/verify/id%2Fwith%20space");
    expect(parseVerificationTask({ id: "verify-failed", claim: "Returned claim", status: "failed", failure: { message: "database password leaked" } })?.failure).toBe("The verification service reported that this task failed.");
  });
});
