import { ChevronDown, ShieldCheck } from "lucide-react";
import type { QualityIssue, UsageResponse } from "../lib/types";
import { count, formatDay, percent } from "./format";

const issueLabels: Record<QualityIssue["code"], string> = {
  invalid_row: "Rejected record",
  exact_duplicate: "Identical duplicate",
  conflicting_duplicate: "Conflicting duplicate",
  missing_service_day: "Missing service-day",
  missing_latency: "Missing P95",
  invalid_latency: "Invalid P95",
  negative_cost: "Negative cost",
  invalid_cost: "Invalid cost",
};

export function QualityDetails({ quality }: { quality: UsageResponse["quality"] }) {
  return (
    <section className="panel quality-panel" aria-labelledby="quality-title">
      <details>
        <summary className="quality-toggle">
          <span className="quality-icon"><ShieldCheck size={20} aria-hidden="true" /></span>
          <span className="quality-heading">
            <span id="quality-title" role="heading" aria-level={2}>Data quality</span>
            <span>{count(quality.observed)} of {count(quality.expected)} service-days ({percent(quality.coveragePct)})</span>
          </span>
          <span className="quality-count">{quality.issues.length} {quality.issues.length === 1 ? "issue" : "issues"}</span>
          <ChevronDown className="quality-chevron" size={18} aria-hidden="true" />
        </summary>
        <div className="quality-body">
          <p>Cost records: {count(quality.costCoverage.recorded)} included, {count(quality.costCoverage.excluded)} excluded.</p>
          {quality.issues.length ? (
            <ul className="quality-list">
              {quality.issues.map((issue, index) => (
                <li key={`${issue.code}-${issue.service}-${issue.date}-${index}`}>
                  <div className="quality-identity">
                    <strong>{issueLabels[issue.code]}</strong>
                    <span>{[issue.date ? formatDay(issue.date, true) : null, issue.service, issue.region].filter(Boolean).join(" · ") || "Record identity unavailable"}</span>
                  </div>
                  <div>
                    <p>{issue.explanation}</p>
                    {issue.originalValues !== undefined ? (
                      <details className="source-values">
                        <summary>Source values</summary>
                        <pre>{JSON.stringify(issue.originalValues, null, 2)}</pre>
                      </details>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          ) : <p>No data-quality issues were recorded for this selection.</p>}
        </div>
      </details>
    </section>
  );
}
