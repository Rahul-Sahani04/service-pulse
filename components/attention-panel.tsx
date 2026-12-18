import { ArrowRight, Info, TriangleAlert } from "lucide-react";
import type { DateRange, Insight } from "../lib/types";
import { count, formatRange, milliseconds, percent, signed } from "./format";

interface Props {
  insights: Insight[];
  message: string | null;
  selectedService: string | null;
  recent: DateRange;
  previous: DateRange | null;
  onSelect: (service: string) => void;
}

export function AttentionPanel({ insights, message, selectedService, recent, previous, onSelect }: Props) {
  const [lead, ...others] = insights;
  if (!lead || !previous) {
    return (
      <section className="panel attention-empty" aria-labelledby="attention-title">
        <Info size={21} aria-hidden="true" />
        <div>
          <h2 id="attention-title">Needs attention</h2>
          <p>{message ?? "No service met the configured deterioration thresholds."}</p>
        </div>
      </section>
    );
  }

  const { comparison, recentFailures } = lead;
  const { changes } = comparison;
  return (
    <section className="panel attention" aria-labelledby="attention-title">
      <div className="attention-top">
        <h2 id="attention-title"><TriangleAlert size={17} aria-hidden="true" />Needs attention</h2>
        <p>{formatRange(previous)} vs {formatRange(recent)}</p>
      </div>
      <div className="attention-body">
        <div className="attention-lead">
          <h3>{lead.service}</h3>
          <p>{lead.recommendation}</p>
          {selectedService !== lead.service ? (
            <button className="attention-action" onClick={() => onSelect(lead.service)}>
              View service <ArrowRight size={15} aria-hidden="true" />
            </button>
          ) : null}
        </div>
        <dl className="attention-stats">
          {lead.triggers.includes("error_rate") ? (
            <div>
              <dt>Error rate change</dt>
              <dd>{changes.errorRatePp === null ? "Unavailable" : signed(changes.errorRatePp, " pp")}</dd>
              <dd className="attention-comparison">{percent(comparison.previous.errorRatePct, 3)} <ArrowRight size={12} aria-hidden="true" /> <span className="sr-only">to</span> {percent(comparison.recent.errorRatePct, 3)}</dd>
            </div>
          ) : null}
          {lead.triggers.includes("latency") ? (
            <div>
              <dt>Median daily P95</dt>
              <dd>{milliseconds(comparison.recent.medianDailyP95Ms)}</dd>
              <dd className="attention-comparison">Previously {milliseconds(comparison.previous.medianDailyP95Ms)}</dd>
            </div>
          ) : null}
          {recentFailures.sharePct !== null ? (
            <div>
              <dt>Share of failures</dt>
              <dd>{percent(recentFailures.sharePct, 1)}</dd>
              <dd className="attention-comparison">{count(recentFailures.service)} of {count(recentFailures.allServices)}</dd>
            </div>
          ) : null}
        </dl>
      </div>
      {!comparison.coverageComplete ? <p className="attention-footer">Comparison uses partial service-day coverage.</p> : null}
      {others.length ? (
        <details className="attention-more">
          <summary>Other flagged services ({others.length})</summary>
          <ul>
            {others.map((insight) => (
              <li key={insight.service}>
                <button className="text-action" onClick={() => onSelect(insight.service)}>{insight.service}</button>
                <p>{insight.evidence}</p>
                <p>{insight.recommendation}</p>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  );
}
