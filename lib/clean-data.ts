import { datesInRange, isIsoDate } from "./dates";
import type { CleanResult, CleanUsage, QualityIssue } from "./types";

type Candidate = Pick<CleanUsage, "date" | "service" | "region" | "requests" | "errors"> & {
  originalService: string;
  p95_ms: unknown;
  cost_usd: unknown;
  sourceIndex: number;
};

export function normalizeService(service: string): string {
  return service.trim().toLowerCase();
}

function nonnegativeNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function isCount(value: unknown): value is number {
  return nonnegativeNumber(value) && Number.isSafeInteger(value);
}

function sameMetrics(a: Candidate, b: Candidate): boolean {
  return a.requests === b.requests && a.errors === b.errors &&
    a.p95_ms === b.p95_ms && a.cost_usd === b.cost_usd;
}

function canonicalSpellings(groups: Iterable<Candidate[]>): Map<string, string> {
  const votes = new Map<string, Map<string, number>>();
  for (const [first, ...rest] of groups) {
    // Each independent key can contribute one vote. Conflicts cannot establish precedence.
    if (rest.some((row) => row.originalService !== first.originalService || !sameMetrics(row, first))) {
      continue;
    }
    const spellings = votes.get(first.service) ?? new Map<string, number>();
    spellings.set(first.originalService, (spellings.get(first.originalService) ?? 0) + 1);
    votes.set(first.service, spellings);
  }

  const canonical = new Map<string, string>();
  for (const [service, spellings] of votes) {
    const total = [...spellings.values()].reduce((sum, count) => sum + count, 0);
    for (const [spelling, count] of spellings) {
      if (count > total / 2) canonical.set(service, spelling);
    }
  }
  return canonical;
}

function resolveGroup(
  group: Candidate[],
  canonical: ReadonlyMap<string, string>,
  issues: QualityIssue[],
): Candidate {
  const [first, ...rest] = group;
  if (!rest.length) return first;

  const { date, service, region } = first;
  if (rest.every((row) => sameMetrics(row, first))) {
    issues.push({
      date, service, region, code: "exact_duplicate",
      explanation: `Kept one of ${group.length} records with identical measurements.`,
      originalValues: { keptSourceIndex: first.sourceIndex, sourceIndexes: group.map((row) => row.sourceIndex) },
    });
    return first;
  }

  const preferred = group.filter((row) => row.originalService === canonical.get(service));
  const preferredRow = preferred[0];
  const resolved = preferredRow && preferred.every((row) => sameMetrics(row, preferredRow));
  const kept = resolved ? preferredRow : first;
  issues.push({
    date, service, region, code: "conflicting_duplicate",
    explanation: resolved
      ? `Kept the record using the observed canonical spelling "${kept.originalService}". This precedence is provisional.`
      : "Canonical spelling did not resolve the conflicting measurements. Kept the first source row provisionally.",
    originalValues: {
      keptSourceIndex: kept.sourceIndex,
      ambiguous: !resolved,
      candidates: group.map(({ originalService, requests, errors, p95_ms, cost_usd, sourceIndex }) => ({
        service: originalService, requests, errors, p95_ms, cost_usd, sourceIndex,
      })),
    },
  });
  return kept;
}

function cleanMetrics(row: Candidate, issues: QualityIssue[]): CleanUsage {
  const { date, service, region, requests, errors, p95_ms, cost_usd } = row;
  if (!nonnegativeNumber(p95_ms)) {
    issues.push({
      date, service, region,
      code: p95_ms === null ? "missing_latency" : "invalid_latency",
      explanation: p95_ms === null
        ? "P95 was unavailable and is excluded from latency calculations."
        : "P95 must be finite and nonnegative. It is treated as unknown.",
      originalValues: { p95_ms: p95_ms ?? null },
    });
  }

  if (!nonnegativeNumber(cost_usd)) {
    const negative = typeof cost_usd === "number" && Number.isFinite(cost_usd) && cost_usd < 0;
    issues.push({
      date, service, region, code: negative ? "negative_cost" : "invalid_cost",
      explanation: negative
        ? "Negative cost could be a credit or invalid data. It is excluded from recorded spend."
        : "Cost is missing or invalid and is excluded from recorded spend.",
      originalValues: { cost_usd: cost_usd ?? null },
    });
  }

  return {
    date, service, region, requests, errors,
    p95_ms: nonnegativeNumber(p95_ms) ? p95_ms : null,
    cost_usd: nonnegativeNumber(cost_usd) ? cost_usd : null,
  };
}

export function cleanUsage(raw: readonly unknown[]): CleanResult {
  const groups = new Map<string, Candidate[]>();
  const issues: QualityIssue[] = [];
  const dates = new Set<string>();
  const serviceRegions = new Map<string, Set<string>>();

  for (const [sourceIndex, value] of raw.entries()) {
    const row = value && typeof value === "object" ? value as Record<string, unknown> : {};
    const originalService = typeof row.service === "string" ? row.service : "";
    const service = normalizeService(originalService) || null;
    const date = isIsoDate(row.date) ? row.date : null;
    const region = typeof row.region === "string" ? row.region.trim() || null : null;

    if (date && service && region) {
      dates.add(date);
      const regions = serviceRegions.get(service) ?? new Set<string>();
      regions.add(region);
      serviceRegions.set(service, regions);
    }

    if (!date || !service || !region || !isCount(row.requests) || !isCount(row.errors) || row.errors > row.requests) {
      issues.push({
        date, service, region, code: "invalid_row",
        explanation: "Row excluded. It needs a valid ISO date, a service and region, and nonnegative integer counts with errors no greater than requests.",
        originalValues: { sourceIndex, row: value },
      });
      continue;
    }

    const key = JSON.stringify([service, date, region]);
    const group = groups.get(key) ?? [];
    group.push({
      date, service, region, originalService, sourceIndex,
      requests: row.requests, errors: row.errors, p95_ms: row.p95_ms, cost_usd: row.cost_usd,
    });
    groups.set(key, group);
  }

  const canonical = canonicalSpellings(groups.values());
  const rows = [...groups.values()]
    .map((group) => cleanMetrics(resolveGroup(group, canonical, issues), issues))
    .sort((a, b) => a.date.localeCompare(b.date) || a.service.localeCompare(b.service) || a.region.localeCompare(b.region));
  const services = [...serviceRegions.keys()].sort();
  const sortedDates = [...dates].sort();
  const range = sortedDates.length ? { start: sortedDates[0], end: sortedDates[sortedDates.length - 1] } : null;

  if (range) {
    const observed = new Set(rows.map(({ date, service }) => JSON.stringify([date, service])));
    for (const date of datesInRange(range)) {
      for (const service of services) {
        if (observed.has(JSON.stringify([date, service]))) continue;
        const regions = serviceRegions.get(service);
        issues.push({
          date, service, region: regions?.size === 1 ? [...regions][0] : null,
          code: "missing_service_day",
          explanation: "No usable record was available for this service-day. Its measurements are unknown.",
        });
      }
    }
  }

  issues.sort((a, b) => (a.date ?? "").localeCompare(b.date ?? "") || (a.service ?? "").localeCompare(b.service ?? ""));
  return { rows, range, services, issues };
}
