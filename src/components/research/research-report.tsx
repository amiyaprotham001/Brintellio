"use client";

import { Button } from "@/components/ui/button";
import { formatDiscoverDate } from "@/lib/discover/contracts";
import type { ResearchReport } from "@/lib/research/report-contract";

type ResearchReportViewProps = {
  report: ResearchReport;
  reportId: string;
  partial: boolean;
  onFollowUp: () => void;
};

function reportAnchorId(reportId: string, suffix: string) {
  const encode = (value: string) => Array.from(value, (character) => character.codePointAt(0)?.toString(16) ?? "").join("_");
  return `research-report-${encode(reportId)}--${encode(suffix)}`;
}

function SourceCitations({
  sourceIds,
  report,
  reportId,
}: {
  sourceIds: string[];
  report: ResearchReport;
  reportId: string;
}) {
  const sources = sourceIds.flatMap((id) => {
    const index = report.sources.findIndex((source) => source.id === id);
    return index < 0
      ? []
      : [{ source: report.sources[index], number: index + 1 }];
  });
  if (sources.length === 0) return null;
  return (
    <p
      className="type-citation mt-3 flex flex-wrap gap-x-3 gap-y-1"
      aria-label="Supporting citations"
    >
      <span className="font-medium text-muted-foreground">Sources:</span>
      {sources.map(({ source, number }) => (
        <a
          key={source.id}
          href={`#${reportAnchorId(reportId, `source-${source.id}`)}`}
          className="min-w-0 max-w-full break-words underline decoration-border underline-offset-2 hover:text-primary [overflow-wrap:anywhere]"
        >
          [{number}] {source.title} (source details)
        </a>
      ))}
    </p>
  );
}

export function ResearchReportView({
  report,
  reportId,
  partial,
  onFollowUp,
}: ResearchReportViewProps) {
  const findingsId = reportAnchorId(reportId, "findings");
  const evidenceId = reportAnchorId(reportId, "evidence");
  const sourcesId = reportAnchorId(reportId, "sources");
  const summaryId = reportAnchorId(reportId, "summary");
  return (
    <section
      aria-label={partial ? "Partial research report" : "Completed research report"}
      className="mt-5 min-w-0 border-t border-border pt-5"
    >
      <div className="reading-column mx-auto min-w-0 space-y-7 sm:space-y-9">
        <header className="space-y-4">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">
            {partial ? "Research report · Partial results" : "Research report · Completed"}
          </p>
          <p className="type-caption text-muted-foreground">This is research-service output, not publisher source text. The report metadata does not identify whether AI generated specific sections.</p>
          {report.question && (
            <div className="rounded-lg border border-border bg-muted/30 p-4 sm:p-5">
              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                Research question
              </p>
              <h2 className="type-subheading mt-2 font-editorial leading-snug tracking-tight">
                {report.question}
              </h2>
            </div>
          )}
          {report.executiveSummary && (
            <section
              aria-labelledby={summaryId}
              className="border-l-2 border-primary pl-4 sm:pl-5"
            >
              <h3
                id={summaryId}
                className="text-xs font-semibold uppercase tracking-[0.12em] text-primary"
              >
                Executive summary
              </h3>
              <p className="type-reading break-words whitespace-pre-wrap font-editorial">
                {report.executiveSummary}
              </p>
            </section>
          )}
        </header>

        {(report.mainFindings.length > 0 ||
          report.sections.length > 0 ||
          report.evidence.length > 0 ||
          report.sources.length > 0) && (
          <nav
            aria-label="Report contents"
            className="rounded-lg border border-border px-4 py-4 sm:px-5"
          >
            <h3 className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
              In this report
            </h3>
            <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm">
              {report.mainFindings.length > 0 && (
                <li>
                  <a
                    className="underline decoration-border underline-offset-4"
                    href={`#${findingsId}`}
                  >
                    Main findings
                  </a>
                </li>
              )}
              {report.sections.map((section, index) => (
                <li key={`${index}-${section.title}`}>
                  <a
                    className="underline decoration-border underline-offset-4"
                    href={`#${reportAnchorId(reportId, `section-${index}`)}`}
                  >
                    {section.title}
                  </a>
                </li>
              ))}
              {report.evidence.length > 0 && (
                <li>
                  <a
                    className="underline decoration-border underline-offset-4"
                    href={`#${evidenceId}`}
                  >
                    Supporting evidence
                  </a>
                </li>
              )}
              {report.sources.length > 0 && (
                <li>
                  <a
                    className="underline decoration-border underline-offset-4"
                    href={`#${sourcesId}`}
                  >
                    Sources
                  </a>
                </li>
              )}
            </ul>
          </nav>
        )}

        {report.mainFindings.length > 0 && (
          <section
            id={findingsId}
            aria-labelledby={`${findingsId}-title`}
          >
            <h3
              id={`${findingsId}-title`}
              className="type-heading font-editorial tracking-tight"
            >
              Main findings
            </h3>
            <ol className="mt-4 space-y-4">
              {report.mainFindings.map((finding, index) => (
                <li
                  key={`${index}-${finding.title}`}
                  className="rounded-lg border border-border bg-card p-4 sm:p-5"
                >
                  <p className="text-xs font-semibold uppercase tracking-[0.12em] text-primary">
                    Finding {index + 1}
                  </p>
                  <h4 className="type-subheading mt-2 font-editorial leading-snug">
                    {finding.title}
                  </h4>
                  <p className="type-body mt-3 break-words whitespace-pre-wrap">
                    {finding.finding}
                  </p>
                  {finding.evidenceStatus && (
                    <p className="type-metadata mt-3 text-muted-foreground">
                      Evidence assessment reported by the service:{" "}
                      <span className="font-medium text-foreground">
                        {finding.evidenceStatus}
                      </span>
                    </p>
                  )}
                  {finding.evidence && (
                    <div className="mt-4 border-l-2 border-success/60 pl-3">
                      <p className="text-xs font-semibold uppercase tracking-[0.1em] text-muted-foreground">
                        Evidence
                      </p>
                      <p className="type-body mt-1 break-words whitespace-pre-wrap">
                        {finding.evidence}
                      </p>
                    </div>
                  )}
                  {finding.interpretation && (
                    <div className="mt-4 border-l-2 border-primary/60 pl-3">
                      <p className="text-xs font-semibold uppercase tracking-[0.1em] text-muted-foreground">
                        Interpretation
                      </p>
                      <p className="break-words whitespace-pre-wrap text-sm leading-relaxed">
                        {finding.interpretation}
                      </p>
                    </div>
                  )}
                  {finding.confidence && (
                    <p className="type-body mt-4 rounded-md bg-muted/50 px-3 py-2">
                      <span className="font-medium">
                        Confidence reported by the service:{" "}
                        {finding.confidence.level}
                      </span>
                      {finding.confidence.explanation && (
                        <span className="mt-1 block text-muted-foreground">
                          {finding.confidence.explanation}
                        </span>
                      )}
                    </p>
                  )}
                  {finding.uncertainty.length > 0 && (
                    <div className="mt-4 rounded-md border border-warning/20 bg-warning-soft p-3">
                      <p className="text-xs font-semibold uppercase tracking-[0.1em] text-muted-foreground">
                        Uncertainty reported by the service
                      </p>
                      <ul className="type-body mt-2 list-disc space-y-1 pl-5">
                        {finding.uncertainty.map((item, itemIndex) => (
                          <li key={`${itemIndex}-${item}`}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {finding.uncertainty.length === 0 && <p className="type-metadata mt-3 text-muted-foreground">No finding-specific uncertainty was reported by the service.</p>}
                  {finding.conflictingEvidence.length > 0 && (
                    <div className="mt-4 space-y-3 border-t border-border pt-4">
                      <h5 className="text-xs font-semibold uppercase tracking-[0.1em] text-muted-foreground">
                        Conflicting evidence
                      </h5>
                      {finding.conflictingEvidence.map(
                        (conflict, conflictIndex) => (
                          <div
                            key={`${conflictIndex}-${conflict.statement}`}
                            className="rounded-md border border-border p-3"
                          >
                            <p className="type-body break-words whitespace-pre-wrap">
                              {conflict.statement}
                            </p>
                            <SourceCitations
                              sourceIds={conflict.sourceIds}
                              report={report}
                              reportId={reportId}
                            />
                          </div>
                        ),
                      )}
                    </div>
                  )}
                  <SourceCitations
                    sourceIds={finding.sourceIds}
                    report={report}
                    reportId={reportId}
                  />
                </li>
              ))}
            </ol>
          </section>
        )}

        {report.sections.map((section, index) => (
          <section
            key={`${index}-${section.title}`}
            id={reportAnchorId(reportId, `section-${index}`)}
            aria-labelledby={`${reportAnchorId(reportId, `section-${index}`)}-title`}
            className="min-w-0 scroll-mt-8"
          >
            <h3
              id={`${reportAnchorId(reportId, `section-${index}`)}-title`}
              className="type-heading font-editorial tracking-tight"
            >
              {section.title}
            </h3>
            <div className="type-body break-words whitespace-pre-wrap">
              {section.content}
            </div>
            <SourceCitations sourceIds={section.sourceIds} report={report} reportId={reportId} />
          </section>
        ))}

        {report.evidence.length > 0 && (
          <section
            id={evidenceId}
            aria-labelledby={`${evidenceId}-title`}
          >
            <h3
              id={`${evidenceId}-title`}
              className="type-heading font-editorial tracking-tight"
            >
              Supporting evidence
            </h3>
            <ul className="mt-4 space-y-3">
              {report.evidence.map((item, index) => (
                <li
                  key={`${index}-${item.statement}`}
                  className="rounded-lg border border-border p-4 sm:p-5"
                >
                  <p className="type-metadata font-semibold uppercase tracking-[0.1em] text-muted-foreground">
                    {item.kind === "conflicting"
                      ? "Conflicting evidence"
                      : item.kind === "context"
                        ? "Context"
                        : item.kind === "unclassified"
                          ? "Evidence type not reported or recognized"
                          : "Supporting evidence"}
                  </p>
                  <p className="type-body break-words whitespace-pre-wrap">
                    {item.statement}
                  </p>
                  {item.interpretation && (
                    <p className="type-ui mt-3 border-l-2 border-primary/50 pl-3 leading-relaxed">
                      <span className="font-medium">Interpretation: </span>
                      {item.interpretation}
                    </p>
                  )}
                  <SourceCitations sourceIds={item.sourceIds} report={report} reportId={reportId} />
                </li>
              ))}
            </ul>
          </section>
        )}

        <section
            aria-labelledby={`${reportAnchorId(reportId, "limitations")}-title`}
            className="rounded-lg border border-border bg-muted/30 p-4 sm:p-5"
          >
            <h3
              id={`${reportAnchorId(reportId, "limitations")}-title`}
              className="type-subheading font-editorial"
            >
              Limitations and uncertainty
            </h3>
            {report.limitations.length > 0
              ? <ul className="type-body mt-3 list-disc space-y-2 pl-5">{report.limitations.map((limitation, index) => <li key={`${index}-${limitation}`}>{limitation}</li>)}</ul>
              : <p className="type-body mt-3 text-muted-foreground">No limitations or report-level uncertainty were reported by the service. This does not establish that none exist.</p>}
        </section>

        {report.sources.length > 0 ? (
          <section
            id={sourcesId}
            aria-labelledby={`${sourcesId}-title`}
          >
            <h3
              id={`${sourcesId}-title`}
              className="type-heading font-editorial tracking-tight"
            >
              Sources
            </h3>
            <ol className="mt-4 divide-y divide-border rounded-lg border border-border px-4 sm:px-5">
              {report.sources.map((source, index) => (
                <li
                  key={source.id}
                  id={reportAnchorId(reportId, `source-${source.id}`)}
                  className="flex min-w-0 scroll-mt-8 flex-col gap-1 py-4 sm:flex-row sm:items-start sm:justify-between sm:gap-5"
                >
                  <div className="min-w-0">
                    <p className="type-metadata text-muted-foreground">
                      [{index + 1}]{" "}
                      {source.publisher ?? "Publisher not provided"}
                    </p>
                    <a
                      href={source.url}
                      target="_blank"
                      rel="noreferrer"
                      className="type-citation mt-1 block max-w-full break-words font-medium leading-relaxed underline decoration-border underline-offset-4 hover:text-primary [overflow-wrap:anywhere]"
                    >
                      {source.title}
                    </a>
                    <p className="type-citation mt-1 break-all text-muted-foreground">
                      {source.url}
                    </p>
                  </div>
                  <dl className="type-metadata shrink-0 space-y-1 text-muted-foreground">
                    <div><dt className="inline">{source.publishedAt ? "Published " : "Publication date "}</dt><dd className="inline">{source.publishedAt ? formatDiscoverDate(source.publishedAt) : "not provided"}</dd></div>
                    <div><dt className="inline">Retrieval date </dt><dd className="inline">{source.retrievedAt ? formatDiscoverDate(source.retrievedAt) : "not provided"}</dd></div>
                  </dl>
                </li>
              ))}
            </ol>
            {report.unlinkedReferenceCount > 0 && (
              <p
                role="note"
                className="type-caption mt-3"
              >
                {report.unlinkedReferenceCount} citation reference
                {report.unlinkedReferenceCount === 1 ? " was" : "s were"}{" "}
                omitted because the service did not return a matching source
                record.
              </p>
            )}
          </section>
        ) : (
          <p className="type-body rounded-md border border-border px-4 py-4 text-muted-foreground">
            The report service did not return source records. No citations are
            shown.
          </p>
        )}

        {report.exports.length > 0 && (
          <section
            aria-labelledby={`${reportAnchorId(reportId, "export")}-title`}
            className="border-t border-border pt-5"
          >
            <h3 id={`${reportAnchorId(reportId, "export")}-title`} className="text-sm font-semibold">
              Export report
            </h3>
            <div className="mt-3 flex flex-wrap gap-2">
              {report.exports.map((item) => (
                <Button
                  key={`${item.format}-${item.url}`}
                  asChild
                  variant="outline"
                  size="sm"
                >
                  <a href={item.url} download>
                    {item.label}
                  </a>
                </Button>
              ))}
            </div>
          </section>
        )}

        {report.unlinkedReferenceCount > 0 && report.sources.length === 0 && (
          <p
            role="note"
            className="type-caption"
          >
            {report.unlinkedReferenceCount} citation reference
            {report.unlinkedReferenceCount === 1 ? " was" : "s were"} omitted
            because the service did not return a matching source record.
          </p>
        )}

        <footer className="border-t border-border pt-5">
          <p className="text-ui leading-relaxed text-muted-foreground">
            Follow-up research starts as a separate task. The current report
            will remain unchanged.
          </p>
          <Button
            type="button"
            variant="outline"
            className="mt-3"
            onClick={onFollowUp}
          >
            Write a follow-up research question
          </Button>
        </footer>
      </div>
    </section>
  );
}
