import { countDays, dateInRange, datesInRange, shiftDate, trailingDateRange } from "./dates";
import type {
  CleanUsage, ComparisonRange, DailyPoint, DateRange, Insight, PeriodComparison, ServiceSummary, Summary, UsageRange,
} from "./types";

const windowDays = 7;
const minimumObservationDays = 5;
const errorThresholdPp = 0.25;
const latencyThresholdPct = 50;
const latencyThresholdMs = 50;

export function comparisonWindows(range: DateRange): ComparisonRange {
  const recent = trailingDateRange(range, windowDays);
  return {
    recent,
    previous: countDays(range) >= 2 * windowDays
      ? { start: shiftDate(range.end, 1 - 2 * windowDays), end: shiftDate(recent.start, -1) } : null,
  };
}

function scopeServices(rows: readonly CleanUsage[], range: UsageRange): string[] {
  return [...new Set(range.services ?? rows.map((row) => row.service))];
}

function percentage(numerator: number | null, denominator: number | null): number | null {
  return numerator !== null && denominator ? 100 * numerator / denominator : null;
}

function median(values: number[]): number | null {
  if (!values.length) return null;
  values.sort((a, b) => a - b);
  const mid = Math.floor(values.length / 2);
  return values.length % 2 ? values[mid] : (values[mid - 1] + values[mid]) / 2;
}

export function summarizeUsage(rows: readonly CleanUsage[], range: UsageRange): Summary {
  const services = new Set(scopeServices(rows, range));
  const observedDays = new Set<string>();
  const regions = new Set<string>();
  const latency: number[] = [];
  let requests = 0;
  let errors = 0;
  let costUsd = 0;
  let included = 0;
  let costRecords = 0;

  for (const row of rows) {
    if (!dateInRange(row.date, range) || !services.has(row.service)) continue;

    included++;
    requests += row.requests;
    errors += row.errors;
    regions.add(row.region);
    observedDays.add(JSON.stringify([row.service, row.date]));

    if (row.cost_usd !== null) {
      costRecords++;
      costUsd += row.cost_usd;
    }
    if (row.p95_ms !== null) latency.push(row.p95_ms);
  }

  const hasSingleLatencySeries = services.size === 1 && regions.size === 1;
  return {
    requests: included ? requests : null,
    errors: included ? errors : null,
    errorRatePct: included ? percentage(errors, requests) : null,
    costUsd: costRecords ? Math.round(costUsd * 100) / 100 : null,
    medianDailyP95Ms: hasSingleLatencySeries ? median(latency) : null,
    coverage: { observed: observedDays.size, expected: services.size * countDays(range) },
    costCoverage: { recorded: costRecords, excluded: included - costRecords },
    latencyObservations: hasSingleLatencySeries ? latency.length : 0,
  };
}

export function buildTrend(rows: readonly CleanUsage[], range: UsageRange): DailyPoint[] {
  const services = scopeServices(rows, range);
  const regions = new Set<string>();
  const byDate = new Map<string, CleanUsage[]>();
  for (const row of rows) {
    if (!dateInRange(row.date, range) || !services.includes(row.service)) continue;
    regions.add(row.region);
    const day = byDate.get(row.date) ?? [];
    day.push(row);
    byDate.set(row.date, day);
  }

  return datesInRange(range).map((date) => {
    const { coverage, requests, errors, errorRatePct, costUsd, costCoverage, medianDailyP95Ms } =
      summarizeUsage(byDate.get(date) ?? [], { start: date, end: date, services });
    return {
      date, requests, errors, errorRatePct, costUsd, coverage, costCoverage,
      p95Ms: regions.size === 1 ? medianDailyP95Ms : null,
    };
  });
}

function difference(recent: number | null, previous: number | null): number | null {
  return recent === null || previous === null ? null : recent - previous;
}

export function comparePeriods(
  rows: readonly CleanUsage[],
  windows: ComparisonRange,
  services?: readonly string[],
): PeriodComparison {
  const recent = summarizeUsage(rows, { ...windows.recent, services });
  const previousWindow = windows.previous;
  const previous = previousWindow
    ? summarizeUsage(rows, { ...previousWindow, services })
    : summarizeUsage([], windows.recent);
  const requestsDelta = difference(recent.requests, previous.requests);
  const costDelta = difference(recent.costUsd, previous.costUsd);
  let latencyDelta = difference(recent.medianDailyP95Ms, previous.medianDailyP95Ms);
  if (latencyDelta !== null && previousWindow) {
    const selected = scopeServices(rows, { ...windows.recent, services });
    const regions = new Set(rows.filter((row) => selected.includes(row.service) && (
      dateInRange(row.date, windows.recent) || dateInRange(row.date, previousWindow)
    )).map((row) => row.region));
    if (regions.size !== 1) latencyDelta = null;
  }
  const coverageComplete = [recent, previous].every(({ coverage }) =>
    coverage.expected > 0 && coverage.observed === coverage.expected,
  );

  return {
    recent,
    previous,
    changes: {
      requestsPct: percentage(requestsDelta, previous.requests),
      errorRatePp: difference(recent.errorRatePct, previous.errorRatePct),
      costPct: percentage(costDelta, previous.costUsd),
      medianDailyP95Ms: latencyDelta,
      medianDailyP95Pct: percentage(latencyDelta, previous.medianDailyP95Ms),
    },
    coverageComplete,
    costCoverageComplete: coverageComplete && [recent, previous].every(({ costCoverage }) => costCoverage.excluded === 0),
  };
}

export function summarizeServices(
  rows: readonly CleanUsage[],
  windows: ComparisonRange,
  services: readonly string[] = scopeServices(rows, windows.recent).sort(),
): ServiceSummary[] {
  return services.map((service) => {
    const serviceRows = rows.filter((row) => row.service === service);
    return {
      service,
      regions: [...new Set(serviceRows.map((row) => row.region))].sort(),
      ...comparePeriods(serviceRows, windows, [service]),
    };
  });
}

function comparableLatencyDelta(comparison: PeriodComparison): number | null {
  const { recent, previous, changes } = comparison;
  return recent.latencyObservations >= minimumObservationDays && previous.latencyObservations >= minimumObservationDays
    ? changes.medianDailyP95Ms
    : null;
}

export function canAssessDeterioration(comparison: PeriodComparison): boolean {
  const { recent, previous, changes } = comparison;
  return recent.coverage.observed >= minimumObservationDays && previous.coverage.observed >= minimumObservationDays && (
    changes.errorRatePp !== null || (comparableLatencyDelta(comparison) !== null && changes.medianDailyP95Pct !== null)
  );
}

export function detectInsights(rows: readonly CleanUsage[], comparisonRange: ComparisonRange): Insight[] {
  if (!comparisonRange.previous) return [];
  const totalErrors = summarizeUsage(rows, comparisonRange.recent).errors ?? 0;
  const insights: Insight[] = [];
  for (const { service, ...summary } of summarizeServices(rows, comparisonRange)) {
    const { recent, previous, changes, coverageComplete, costCoverageComplete } = summary;
    const comparison = { recent, previous, changes, coverageComplete, costCoverageComplete };
    if (!canAssessDeterioration(comparison)) continue;

    const triggers: Insight["triggers"] = [];
    const evidence: string[] = [];
    // A small tolerance keeps floating-point subtraction from missing the inclusive threshold.
    if (changes.errorRatePp !== null && changes.errorRatePp >= errorThresholdPp - 1e-12) {
      triggers.push("error_rate");
      evidence.push(`Error rate rose from ${previous.errorRatePct?.toFixed(5)}% to ${recent.errorRatePct?.toFixed(5)}% (+${changes.errorRatePp.toFixed(5)} pp)`);
    }

    const latencyDelta = comparableLatencyDelta(comparison);
    if (latencyDelta !== null && latencyDelta >= latencyThresholdMs &&
        changes.medianDailyP95Pct !== null && changes.medianDailyP95Pct >= latencyThresholdPct) {
      triggers.push("latency");
      evidence.push(`Median daily P95 rose from ${previous.medianDailyP95Ms} ms to ${recent.medianDailyP95Ms} ms`);
    }

    if (!triggers.length || recent.errors === null) continue;
    insights.push({
      service, comparison, triggers,
      recentFailures: { service: recent.errors, allServices: totalErrors, sharePct: percentage(recent.errors, totalErrors) },
      evidence: `${evidence.join(". ")}.`,
      recommendation: `Review ${service} error logs and latency traces for ${comparisonRange.recent.start} through ${comparisonRange.recent.end}.`,
    });
  }

  return insights.sort((a, b) =>
    (b.comparison.changes.errorRatePp ?? -Infinity) - (a.comparison.changes.errorRatePp ?? -Infinity) ||
    (comparableLatencyDelta(b.comparison) ?? -Infinity) - (comparableLatencyDelta(a.comparison) ?? -Infinity) ||
    a.service.localeCompare(b.service),
  );
}
