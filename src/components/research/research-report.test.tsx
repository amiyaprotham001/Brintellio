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
  evidence: [{ statement: "The annual allocation rose in the cited record.", kind: "supporting", interpretation: "This supports the finding for that region.", sourceIds: ["source-1"] }],
  limitations: ["Coverage differs between regions."],
  sources: [
    { id: "source-1", title: "Transit Budget Report", publisher: "Example Agency", url: "https://agency.example/reports/transit", publishedAt: "2026-03-01T00:00:00Z" },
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
    expect(screen.getByRole("heading", { name: "Main findings" })).toBeDefined();
    expect(screen.getAllByText("Evidence", { selector: "p" })).toHaveLength(2);
    expect(screen.getByText("Interpretation", { selector: "p" })).toBeDefined();
    expect(screen.getByText("Confidence reported by the service: Moderate")).toBeDefined();
    expect(screen.getByText("Uncertainty reported by the service")).toBeDefined();
    expect(screen.getByText("Conflicting evidence")).toBeDefined();
    expect(screen.getByText(reportResponse.mainFindings[0].finding).className).toContain("type-body");
    expect(screen.getAllByLabelText("Supporting citations")[0].className).toContain("type-citation");
    expect(screen.getByText("Published Mar 1, 2026")).toBeDefined();
    const citationLinks = screen.getAllByRole("link", { name: /\[1\] Transit Budget Report \(source details\)/ });
    expect(citationLinks.length).toBeGreaterThan(1);
    const sourceLink = screen.getAllByRole("link").find((link) => link.getAttribute("href") === "https://agency.example/reports/transit");
    expect(sourceLink).toBeDefined();
    expect(citationLinks.every((link) => link.getAttribute("href") === `#${sourceLink?.closest("li")?.id}`)).toBe(true);
    expect(screen.getByRole("link", { name: "Download PDF" }).getAttribute("href")).toBe("/api/v1/research/task-1/exports/export-1");
    expect(screen.queryByRole("link", { name: "Unsafe format" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Unsafe URL" })).toBeNull();
    expect(screen.getByText(/citation reference was omitted because the service did not return a matching source record/)).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "Write a follow-up research question" }));
    expect(onFollowUp).toHaveBeenCalledTimes(1);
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
    expect(screen.getByText("The report service did not return source records. No citations are shown.")).toBeDefined();
    expect(screen.getByText(/citation reference was omitted/)).toBeDefined();
  });
});
