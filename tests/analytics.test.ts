import { expect, test } from "vitest";
import raw from "../data/service-usage.json";
import { buildTrend, comparePeriods, comparisonWindows, detectInsights, summarizeUsage } from "../lib/analytics";
import { cleanUsage } from "../lib/clean-data";
import { datesInRange, trailingDateRange } from "../lib/dates";

const { rows, range, services } = cleanUsage(raw);
const windows = comparisonWindows(range!);
const baseline = windows.previous!;

test("matches the PRD headline metrics and coverage for the two seven-day windows", () => {
  expect(windows).toEqual({
    recent: { start: "2026-10-24", end: "2026-10-30" },
    previous: { start: "2026-10-17", end: "2026-10-23" },
  });

  const { recent, previous, changes, coverageComplete, costCoverageComplete } = comparePeriods(rows, windows);
  expect(recent).toMatchObject({
    requests: 10454127, errors: 62655, costUsd: 3974.71, coverage: { observed: 56, expected: 56 },
    medianDailyP95Ms: null, costCoverage: { recorded: 56, excluded: 0 },
  });
  expect(previous).toMatchObject({
    requests: 9890466, errors: 34393, costUsd: 3776.71, coverage: { observed: 55, expected: 56 },
  });
  expect(recent.errorRatePct).toBeCloseTo(0.59933, 5);
  expect(previous.errorRatePct).toBeCloseTo(0.34774, 5);
  expect(changes.errorRatePp).toBeCloseTo(0.25159, 5);
  expect(changes.requestsPct).toBeCloseTo(100 * 563661 / 9890466, 8);
  expect(changes.costPct).toBeCloseTo(100 * 198 / 3776.71, 8);
  expect(coverageComplete).toBe(false);
  expect(costCoverageComplete).toBe(false);

  const full = summarizeUsage(rows, { ...range!, services });
  expect(full.coverage).toEqual({ observed: 239, expected: 240 });
  expect(full.costCoverage).toEqual({ recorded: 238, excluded: 1 });
});

test("provides all 30 dates with partial aggregate days and explicit selected-service gaps", () => {
  const daily = buildTrend(rows, range!);
  expect(daily).toHaveLength(30);
  expect(daily[0].date).toBe("2026-10-01");
  expect(daily.at(-1)?.date).toBe("2026-10-30");
  const partial = daily[18];
  expect(partial).toMatchObject({ date: "2026-10-19", coverage: { observed: 7, expected: 8 }, p95Ms: null });
  expect(partial.requests).toBe(rows.filter((row) => row.date === partial.date)
    .reduce((sum, row) => sum + row.requests, 0));

  const gateway = buildTrend(rows, { ...range!, services: ["web-gateway"] });
  expect(gateway[18]).toMatchObject({
    date: "2026-10-19", coverage: { observed: 0, expected: 1 },
    requests: null, errors: null, errorRatePct: null, p95Ms: null, costUsd: null,
  });
  expect(buildTrend(rows, { ...range!, services: ["auth-api"] })[14]).toMatchObject({
    date: "2026-10-15", p95Ms: null, requests: expect.any(Number),
  });
  expect(buildTrend(rows, { ...range!, services: ["search"] })[8]).toMatchObject({
    date: "2026-10-09", costUsd: null, costCoverage: { recorded: 0, excluded: 1 },
  });
});

test("derives the PRD's search deterioration and share of all recent failures", () => {
  const search = detectInsights(rows, windows)[0];
  expect(search.service).toBe("search");
  expect(search.triggers).toEqual(["error_rate", "latency"]);
  expect(search.comparison.previous.errorRatePct).toBeCloseTo(0.84051, 5);
  expect(search.comparison.recent.errorRatePct).toBeCloseTo(2.69508, 5);
  expect(search.comparison.changes.errorRatePp).toBeCloseTo(1.85457, 5);
  expect(search.comparison.previous.medianDailyP95Ms).toBe(264);
  expect(search.comparison.recent.medianDailyP95Ms).toBe(1102);
  expect(search.recentFailures).toMatchObject({ service: 42156, allServices: 62655 });
  expect(search.recentFailures.sharePct).toBeCloseTo(67.3, 1);
});

test("uses weighted error rates and reports zero denominators and absent measurements as unavailable", () => {
  const first = { ...rows[0], requests: 100, errors: 10, cost_usd: 0, p95_ms: null };
  const second = { ...first, date: "2026-10-02", requests: 900, errors: 0, cost_usd: null };
  const selectedRange = { start: first.date, end: second.date, services: [first.service] };
  expect(summarizeUsage([first, second], selectedRange)).toMatchObject({
    requests: 1000, errorRatePct: 1, costUsd: 0, medianDailyP95Ms: null,
  });
  expect(summarizeUsage([{ ...first, requests: 0, errors: 0 }], selectedRange)).toMatchObject({
    requests: 0, errors: 0, errorRatePct: null,
  });
  expect(summarizeUsage([], selectedRange)).toMatchObject({
    requests: null, errorRatePct: null, costUsd: null, coverage: { observed: 0, expected: 2 },
  });

  const previousOnly = { ...first, date: baseline.end, requests: 0, errors: 0 };
  const recentOnly = { ...first, date: windows.recent.end };
  expect(comparePeriods([previousOnly, recentOnly], windows).changes).toMatchObject({
    requestsPct: null, costPct: null, errorRatePp: null,
  });
});

test("requires five observed request days and five valid P95 values for latency evidence", () => {
  const search = rows.filter((row) => row.service === "search" && row.date >= baseline.start);
  const sparseRequests = search.filter((row) => row.date !== "2026-10-24" &&
    row.date !== "2026-10-25" && row.date !== "2026-10-26");
  expect(detectInsights(sparseRequests, windows)).toEqual([]);

  const sparseLatency = search.map((row) => row.date >= "2026-10-28" ? { ...row, p95_ms: null } : row);
  expect(detectInsights(sparseLatency, windows)[0].triggers).toEqual(["error_rate"]);

  const mixedRegions = search.map((row) => row.date >= windows.recent.start ? { ...row, region: "us-east-1" } : row);
  expect(detectInsights(mixedRegions, windows)[0].triggers).toEqual(["error_rate"]);
  expect(comparePeriods(mixedRegions, windows).changes.medianDailyP95Ms).toBeNull();
  const mixedTrend = buildTrend(mixedRegions, { start: baseline.start, end: windows.recent.end });
  expect(mixedTrend).toHaveLength(14);
  expect(mixedTrend.every((point) => point.p95Ms === null)).toBe(true);
  expect(mixedTrend[0].requests).toBe(mixedRegions[0].requests);
});

test("uses inclusive insight thresholds and orders ties by latency increase", () => {
  const search = rows.filter((row) => row.service === "search" && row.date >= baseline.start);
  const candidates = search.flatMap((row) => {
    const recent = row.date >= windows.recent.start;
    const base = { ...row, requests: 400, errors: recent ? 2 : 1 };
    return [
      { ...base, service: "moderate", p95_ms: recent ? 150 : 100 },
      { ...base, service: "larger", p95_ms: recent ? 180 : 100 },
      { ...base, service: "latency-only", errors: 1, p95_ms: recent ? 150 : 100 },
      { ...base, service: "below-latency", errors: 1, p95_ms: recent ? 149 : 100 },
    ];
  });
  expect(detectInsights(candidates, windows).map(({ service, triggers }) => ({ service, triggers }))).toEqual([
    { service: "larger", triggers: ["error_rate", "latency"] },
    { service: "moderate", triggers: ["error_rate", "latency"] },
    { service: "latency-only", triggers: ["latency"] },
  ]);
});

test("anchors presets to the snapshot end and clips them at the available start", () => {
  expect(trailingDateRange(range!, 7)).toEqual({ start: "2026-10-24", end: "2026-10-30" });
  expect(trailingDateRange(range!, 14)).toEqual({ start: "2026-10-17", end: "2026-10-30" });
  const bounds = { start: "2024-02-28", end: "2024-03-01" };
  expect(trailingDateRange(bounds, 7)).toEqual(bounds);
  expect(datesInRange(bounds)).toEqual(["2024-02-28", "2024-02-29", "2024-03-01"]);
});

test.each([
  ["2026-10-30", "2026-10-30", null],
  ["2026-10-27", "2026-10-27", null],
  ["2026-10-24", "2026-10-24", null],
  ["2026-10-18", "2026-10-24", null],
  ["2026-10-17", "2026-10-24", "2026-10-17"],
  ["2026-10-01", "2026-10-24", "2026-10-17"],
])("bounds the comparison for a selection starting on %s", (start, recentStart, previousStart) => {
  const windows = comparisonWindows({ start, end: "2026-10-30" });
  expect(windows.recent).toEqual({ start: recentStart, end: "2026-10-30" });
  expect(windows.previous).toEqual(previousStart ? { start: previousStart, end: "2026-10-23" } : null);
  if (!previousStart) {
    const result = comparePeriods(rows, windows);
    expect(result.previous).toMatchObject({ requests: null, coverage: { observed: 0, expected: 0 } });
    expect(Object.values(result.changes)).toEqual([null, null, null, null, null]);
    expect(detectInsights(rows, windows)).toEqual([]);
  }
});
