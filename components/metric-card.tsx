import { Activity, ArrowDown, ArrowUp, CircleDollarSign, Database, Info, Minus } from "lucide-react";
import type { DateRange, PeriodComparison } from "../lib/types";
import { count, formatRange, percent, signed, unavailable, usd } from "./format";

export function Change({ value, unit, indicateDeterioration = false }: {
  value: number | null;
  unit: string;
  indicateDeterioration?: boolean;
}) {
  if (value === null) return <span className="metric-change muted">Change unavailable</span>;
  const direction = value > 0 ? "Increase" : value < 0 ? "Decrease" : "No change";
  const Icon = value > 0 ? ArrowUp : value < 0 ? ArrowDown : Minus;
  const tone = indicateDeterioration && value !== 0 ? (value > 0 ? "tone-worse" : "tone-better") : "tone-neutral";
  return (
    <span className={`metric-change ${tone}`}>
      <Icon size={13} strokeWidth={2.2} aria-hidden="true" />
      <span className="sr-only">{direction} </span>{signed(value, unit)}
    </span>
  );
}

export function Metrics({ summary, recent, previous }: { summary: PeriodComparison; recent: DateRange; previous: DateRange | null }) {
  const cards = [
    { label: "Requests", icon: Database, current: count(summary.recent.requests), before: count(summary.previous.requests), change: summary.changes.requestsPct, unit: "%" },
    { label: "Weighted error rate", icon: Activity, current: percent(summary.recent.errorRatePct, 3), before: percent(summary.previous.errorRatePct, 3), change: summary.changes.errorRatePp, unit: " pp" },
    { label: "Recorded spend", icon: CircleDollarSign, current: usd(summary.recent.costUsd), before: usd(summary.previous.costUsd), change: summary.changes.costPct, unit: "%" },
  ];
  const partialCoverage = summary.recent.coverage.observed < summary.recent.coverage.expected || (previous !== null && !summary.coverageComplete);
  const recentExcluded = summary.recent.costCoverage.excluded;
  const previousExcluded = summary.previous.costCoverage.excluded;
  return (
    <section aria-labelledby="metrics-title">
      <div className="section-heading metrics-heading">
        <h2 id="metrics-title">Headline metrics</h2>
        <p><strong>{formatRange(recent)}</strong>{previous ? ` vs ${formatRange(previous)}` : " · Previous period unavailable"}</p>
      </div>
      <div className="metric-grid">
        {cards.map((card) => (
          <div className="panel metric-card" key={card.label}>
            <h3><card.icon size={17} aria-hidden="true" />{card.label}</h3>
            <p className={`metric-value${card.current === unavailable ? " metric-unavailable" : ""}`}>{card.current}</p>
            <div className="metric-context">
              {previous ? <span>Previously <strong>{card.before}</strong></span> : null}
              <Change value={card.change} unit={card.unit} indicateDeterioration={card.unit === " pp"} />
            </div>
          </div>
        ))}
      </div>
      {partialCoverage || recentExcluded || previousExcluded ? (
        <p className="coverage-note">
          <Info size={16} aria-hidden="true" />
          <span>
            {partialCoverage ? <>Partial coverage. Recent {summary.recent.coverage.observed}/{summary.recent.coverage.expected} service-days{previous ? `, previous ${summary.previous.coverage.observed}/${summary.previous.coverage.expected}` : ""}. </> : null}
            {recentExcluded || previousExcluded
              ? (previous ? <>Recent cost exclusions {recentExcluded}. Previous cost exclusions {previousExcluded}.</>
                : <>{recentExcluded} cost {recentExcluded === 1 ? "record" : "records"} excluded.</>) : null}
          </span>
        </p>
      ) : null}
    </section>
  );
}
