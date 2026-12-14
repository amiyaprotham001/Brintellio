import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { parseResearchReport } from "@/lib/research/report-contract";
import { ResearchReportView } from "./research-report";

afterEach(cleanup);

const reportResponse = {
  question: "How has public transit funding changed since 2020?",
  executiveSummary: "Funding increased in the reviewed regions, with uneven results.",
  mainFindings: [{
    title: "Funding grew unevenly",
    finding: "Two reviewed regions increased annual transit funding.",
    evidence: "The cited budget records show increased allocations.",
    interpretation: "The direction is consistent, but the size of the increase varies.",
    confidence: { level: "Moderate", explanation: "Only two regions had comparable records." },
    uncertainty: ["One region did not publish comparable figures."],
    conflictingEvidence: [{ statement: "A separate report describes a reduced program allocation.", sourceIds: ["source-1"] }],
    sourceIds: ["source-1", "missing-source"],
  }],
  sections: [{ title: "Regional comparison", content: "The available data differs by region.", sourceIds: ["source-1"] }],
  evidence: [
    { statement: "The annual allocation rose in the cited record.", kind: "supporting", interpretation: "This supports the finding for that region.", sourceIds: ["source-1"] },
    { statement: "The kind was not recognized.", kind: "insufficient", sourceIds: ["source-1"] },
  ],
  limitations: ["Coverage differs between regions."],
  sources: [
    { id: "source-1", title: "Transit Budget Report", publisher: "Example Agency", url: "https://agency.example/reports/transit", publishedAt: "2026-03-01T00:00:00Z", retrievedAt: "2026-03-03T12:00:00Z" },
    { id: "invalid-source", title: "Untrusted source", url: "javascript:alert(1)", publishedAt: "not-a-date" },
  ],
  exports: [
    { format: "pdf", label: "Download PDF", url: "/api/v1/research/task-1/exports/export-1" },
    { format: "html", label: "Unsafe format", url: "https://agency.example/report.html" },
    { format: "docx", label: "Unsafe URL", url: "javascript:alert(1)" },
  ],
};

describe("research report experience", () => {
  it("resolves citations only to returned HTTPS sources and keeps supported report metadata", () => {
    const report = parseResearchReport(reportResponse, { question: "Fallback question" });

    expect(report).not.toBeNull();
    expect(report?.question).toBe(reportResponse.question);
    expect(report?.sources).toHaveLength(1);
    expect(report?.sources[0].url).toBe("https://agency.example/reports/transit");
    expect(report?.mainFindings[0].sourceIds).toEqual(["source-1"]);
    expect(report?.mainFindings[0].conflictingEvidence[0].sourceIds).toEqual(["source-1"]);
    expect(report?.evidence[1].kind).toBe("unclassified");
    expect(report?.sources[0].retrievedAt).toBe("2026-03-03T12:00:00Z");
    expect(report?.unlinkedReferenceCount).toBe(1);
    expect(report?.exports).toEqual([{ format: "pdf", label: "Download PDF", url: "/api/v1/research/task-1/exports/export-1" }]);
  });

  it("renders claims and sibling source records from the established task response shape", () => {
    const report = parseResearchReport({
      summary: "The service returned a short report.",
      claims: [{ text: "The program expanded.", evidenceStatus: "mixed", sourceIds: ["source-legacy"] }],
    }, { sources: [{ id: "source-legacy", title: "Program audit", url: "https://audit.example/program" }] });

    expect(report?.executiveSummary).toBe("The service returned a short report.");
    expect(report?.mainFindings[0].finding).toBe("The program expanded.");
    expect(report?.mainFindings[0].evidenceStatus).toBe("mixed");
    expect(report?.mainFindings[0].sourceIds).toEqual(["source-legacy"]);
    expect(report?.sources[0].title).toBe("Program audit");
  });

  it("renders a readable report with linked sources, evidence distinctions and backend-only exports", () => {
    const report = parseResearchReport(reportResponse);
    expect(report).not.toBeNull();
    const onFollowUp = vi.fn();
    render(<ResearchReportView report={report!} reportId="task-1" partial={false} onFollowUp={onFollowUp} />);

    expect(screen.getByRole("heading", { name: reportResponse.question })).toBeDefined();
    expect(screen.getByRole("heading", { name: "Executive summary" })).toBeDefined();
    expect(screen.getByText(/research-service output, not publisher source text/i)).toBeDefined();
    expect(screen.getByRole("heading", { name: "Main findings" })).toBeDefined();
    expect(screen.getAllByText("Evidence", { selector: "p" })).toHaveLength(1);
    expect(screen.getByText("Interpretation", { selector: "p" })).toBeDefined();
    expect(screen.getByText("Confidence reported by the service: Moderate")).toBeDefined();
    expect(screen.getByText("Uncertainty reported by the service")).toBeDefined();
    expect(screen.getByText("Conflicting evidence")).toBeDefined();
    expect(screen.getByText(reportResponse.mainFindings[0].finding).className).toContain("type-body");
    expect(screen.getAllByLabelText("Source citations")[0].className).toContain("type-citation");
    expect(screen.getByText("Mar 1, 2026")).toBeDefined();
    expect(screen.getByText("Mar 3, 2026")).toBeDefined();
    expect(screen.getByText("Evidence type not reported or recognized")).toBeDefined();
    const citationLinks = screen.getAllByRole("link", { name: /\[1\] Transit Budget Report \(source details\)/ });
    expect(citationLinks.length).toBeGreaterThan(1);
    const sourceLink = screen.getAllByRole("link").find((link) => link.getAttribute("href") === "https://agency.example/reports/transit");
    expect(sourceLink).toBeDefined();
    expect(citationLinks.every((link) => link.getAttribute("href") === `#${sourceLink?.closest("li")?.id}`)).toBe(true);
    expect(screen.getByRole("link", { name: "Download PDF" }).getAttribute("href")).toBe("/api/v1/research/task-1/exports/export-1");
    expect(screen.queryByRole("link", { name: "Unsafe format" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Unsafe URL" })).toBeNull();
    expect(screen.getByText(/citation reference was omitted because a matching, usable source record was not available/)).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "Write a follow-up research question" }));
    expect(onFollowUp).toHaveBeenCalledTimes(1);
  });

  it("uses collision-free anchors for returned source records", () => {
    const report = parseResearchReport({
      mainFindings: [{ finding: "A claim supported by two returned records.", sourceIds: ["src:a", "src/a"] }],
      sources: [
        { id: "src:a", title: "Colon source", url: "https://example.test/colon" },
        { id: "src/a", title: "Slash source", url: "https://example.test/slash" },
      ],
    });
    expect(report).not.toBeNull();
    render(<ResearchReportView report={report!} reportId="task-anchors" partial={false} onFollowUp={() => undefined} />);

    const sourceRecords = screen.getAllByRole("link").filter((link) => link.getAttribute("href")?.startsWith("https://example.test/"));
    const sourceIds = sourceRecords.map((link) => link.closest("li")?.id);
    expect(new Set(sourceIds).size).toBe(2);
    const citationLinks = screen.getAllByRole("link", { name: /source details/ });
    expect(new Set(citationLinks.map((link) => link.getAttribute("href"))).size).toBe(2);
    expect(citationLinks.map((link) => link.getAttribute("href"))).toEqual(sourceIds.map((id) => `#${id}`));
  });

  it("keeps anchors unique and scoped when the same report appears twice", () => {
    const report = parseResearchReport(reportResponse)!;
    const { container } = render(<><ResearchReportView report={report} reportId="task-1" partial={false} onFollowUp={() => undefined} /><ResearchReportView report={report} reportId="task-1" partial={false} onFollowUp={() => undefined} /></>);
    const ids = Array.from(container.querySelectorAll("[id]"), (node) => node.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const region of screen.getAllByRole("group", { name: "Completed research report" })) {
      const contents = within(region).getByRole("group", { name: "Report contents" });
      for (const link of within(contents).getAllByRole("link")) {
        const id = link.getAttribute("href")?.slice(1);
        expect(id && region.contains(document.getElementById(id))).toBe(true);
      }
      for (const link of within(region).getAllByRole("link", { name: /source details/ })) {
        const id = link.getAttribute("href")?.slice(1);
        expect(id && region.contains(document.getElementById(id))).toBe(true);
      }
    }
  });

  it("preserves exact source IDs and does not link differently spaced IDs", () => {
    const report = parseResearchReport({ mainFindings: [{ finding: "A finding", sourceIds: ["id", " id "] }], sources: [{ id: " id ", title: "Source", url: "https://EXAMPLE.test:443/source?x=1#part" }] });
    expect(report?.sources[0].id).toBe(" id ");
    expect(report?.sources[0].url).toBe("https://EXAMPLE.test:443/source?x=1#part");
    expect(report?.mainFindings[0].sourceIds).toEqual([" id "]);
    expect(report?.unlinkedReferenceCount).toBe(1);
  });

  it("counts malformed non-array sourceIds without inventing citations", () => {
    const report = parseResearchReport({
      mainFindings: [
        { finding: "Malformed finding", sourceIds: "source-1", conflictingEvidence: [{ statement: "Malformed conflict", sourceIds: { id: "source-1" } }] },
        { finding: "Missing references", sourceIds: null },
      ],
      sections: [{ title: "Section", content: "Section content", sourceIds: 42 }],
      evidence: [{ statement: "Evidence", sourceIds: false }, { statement: "No references" }],
      sources: [{ id: "source-1", title: "Source", url: "https://example.test/source" }],
    });
    expect(report?.mainFindings.map((finding) => finding.sourceIds)).toEqual([[], []]);
    expect(report?.mainFindings[0].conflictingEvidence[0].sourceIds).toEqual([]);
    expect(report?.sections[0].sourceIds).toEqual([]);
    expect(report?.evidence.map((item) => item.sourceIds)).toEqual([[], []]);
    expect(report?.unlinkedReferenceCount).toBe(4);
    render(<ResearchReportView report={report!} reportId="malformed" partial={false} onFollowUp={() => undefined} />);
    expect(screen.queryByRole("link", { name: /source details/ })).toBeNull();
    expect(screen.getByText(/4 citation references were omitted/)).toBeDefined();
  });

  it("does not create citations to ambiguous duplicate source records", () => {
    const report = parseResearchReport({ mainFindings: [{ finding: "A finding", sourceIds: ["duplicate"] }], sources: [
      { id: "duplicate", title: "First", url: "https://example.test/first" },
      { id: "duplicate", title: "Second", url: "https://example.test/second" },
    ] });
    expect(report?.sources).toEqual([]);
    expect(report?.mainFindings[0].sourceIds).toEqual([]);
    expect(report?.unlinkedReferenceCount).toBe(1);
  });

  it("rejects normalized and encoded traversal in relative export URLs", () => {
    const report = parseResearchReport({ exports: [
      { format: "pdf", url: "/api/v1/research/task/exports/report" },
      { format: "pdf", url: "/api/v1/research/../../other" },
      { format: "pdf", url: "/api/v1/research/%2e%2e/other" },
      { format: "pdf", url: "/api/v1/research/%252e%252e%252fother" },
      { format: "pdf", url: "/api/v1/research/%5c%5cevil" },
      { format: "pdf", url: "/api/v1/research/%broken" },
    ] });
    expect(report?.exports).toEqual([{ format: "pdf", label: "PDF", url: "/api/v1/research/task/exports/report" }]);
  });

  it("makes unreported finding uncertainty and report limitations explicit", () => {
    const report = parseResearchReport({ mainFindings: [{ finding: "A service-provided finding." }] });
    expect(report).not.toBeNull();
    render(<ResearchReportView report={report!} reportId="task-missing-limits" partial={false} onFollowUp={() => undefined} />);

    expect(screen.getByText("No finding-specific uncertainty was reported by the service.")).toBeDefined();
    expect(screen.getByText(/No limitations or report-level uncertainty were reported by the service/)).toBeDefined();
  });

  it("does not render a citation or source link when no matching source record is returned", () => {
    const report = parseResearchReport({
      mainFindings: [{ finding: "Unlinked claim", sourceIds: ["not-returned"] }],
      sources: [],
    });
    expect(report).not.toBeNull();
    render(<ResearchReportView report={report!} reportId="task-2" partial={false} onFollowUp={() => undefined} />);

    const findings = screen.getByRole("heading", { name: "Main findings" }).parentElement;
    expect(findings).not.toBeNull();
    expect(within(findings as HTMLElement).queryByRole("link")).toBeNull();
    expect(screen.getByText("No usable source records were available in the report response. No citations are shown.")).toBeDefined();
    expect(screen.getByText(/citation reference was omitted/)).toBeDefined();
  });
});
