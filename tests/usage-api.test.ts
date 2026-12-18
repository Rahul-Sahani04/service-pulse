import { expect, test } from "vitest";
import { GET } from "../app/api/usage/route";
import type { UsageResponse } from "../lib/types";

function request(query = "") {
  return GET(new Request(`http://localhost/api/usage${query}`));
}

test("serves the default snapshot and accepts the all-services alias", async () => {
  const response = request();
  expect(response.status).toBe(200);
  expect(response.headers.get("content-type")).toContain("application/json");
  const body: UsageResponse = await response.json();
  expect(body.meta).toMatchObject({
    startDate: "2026-10-01", endDate: "2026-10-30", reportingDate: "2026-10-30", selectedService: null,
  });
  expect(body.meta.services).toHaveLength(8);
  expect(body.records).toHaveLength(239);
  expect(body.daily).toHaveLength(30);
  expect(body.serviceBreakdown).toHaveLength(8);
  expect(body.quality).toMatchObject({ observed: 239, expected: 240 });
  expect(body.quality.coveragePct).toBeCloseTo(99.58, 2);
  expect(body.insights[0].service).toBe("search");
  expect(await request("?service=all").json()).toEqual(body);
});

test("filters every data section while retaining the service selector and global failure denominator", async () => {
  const response = request("?service=%20SEARCH%20");
  expect(response.status).toBe(200);
  const body: UsageResponse = await response.json();
  expect(body.meta.selectedService).toBe("search");
  expect(body.meta.services).toHaveLength(8);
  expect(body.records).toHaveLength(30);
  expect(body.records.every(({ service }) => service === "search")).toBe(true);
  expect(body.summary.recent).toMatchObject({ requests: 1564182, costUsd: 782.03, medianDailyP95Ms: 1102 });
  expect(body.daily).toHaveLength(30);
  expect(body.daily[8].costUsd).toBeNull();
  expect(body.serviceBreakdown).toMatchObject([{ service: "search", regions: ["ap-southeast-1"] }]);
  expect(body.insights).toMatchObject([{ service: "search", recentFailures: { allServices: 62655 } }]);
  expect(body.quality).toMatchObject({
    observed: 30, expected: 30, costCoverage: { recorded: 29, excluded: 1 },
    issues: [{ code: "negative_cost", service: "search" }],
  });
});

test("returns the missing web-gateway day and an explicit empty-insight message", async () => {
  const body: UsageResponse = await request("?service=web-gateway").json();
  expect(body.records).toHaveLength(29);
  expect(body.daily[18]).toMatchObject({ date: "2026-10-19", requests: null, p95Ms: null });
  expect(body.quality).toMatchObject({
    observed: 29, expected: 30, issues: [{ code: "missing_service_day", service: "web-gateway" }],
  });
  expect(body.insights).toEqual([]);
  expect(body.insightMessage).toContain("No service met");
});

test("keeps summaries, timelines and audit entries consistent for every listed service", async () => {
  const full: UsageResponse = await request().json();
  for (const selected of full.meta.services) {
    const response = request(`?service=${encodeURIComponent(selected)}`);
    expect(response.status).toBe(200);
    const filtered: UsageResponse = await response.json();
    expect(filtered.meta.selectedService).toBe(selected);
    expect(filtered.meta.services).toEqual(full.meta.services);
    expect(filtered.records).toEqual(full.records.filter(({ service }) => service === selected));
    expect(filtered.daily.map(({ date }) => date)).toEqual(full.daily.map(({ date }) => date));
    expect(filtered.serviceBreakdown).toHaveLength(1);
    const { service, regions, ...summary } = filtered.serviceBreakdown[0];
    expect(service).toBe(selected);
    expect(regions).toEqual([...new Set(filtered.records.map(({ region }) => region))]);
    expect(filtered.summary).toEqual(summary);
    expect(filtered.quality.issues).toEqual(full.quality.issues.filter(({ service }) => service === selected));
    expect(filtered.insights).toEqual(full.insights.filter(({ service }) => service === selected));
  }
});

test.each(["?service=unknown", "?service=", "?service=search&service=all"])("rejects an invalid filter %s", async (query) => {
  const response = request(query);
  expect(response.status).toBe(400);
  expect(await response.json()).toEqual({ error: expect.any(String) });
});

test.each([
  "from=", "to=", "from=2026-10-1", "from=2026-02-29", "to=2026-09-31", "to=2026-10-32",
  "from=%202026-10-01", "to=2026-10-30T00:00:00Z", "to=2026-10-30%0A",
  "from=2026-09-30", "to=2026-10-31", "from=2026-10-20&to=2026-10-19",
  "from=2026-10-01&from=2026-10-01", "to=2026-10-30&to=2026-10-29", "service=search&to=bad",
])("rejects invalid date parameters %s", async (query) => {
  const response = request(`?${query}`);
  expect(response.status).toBe(400);
  expect(await response.json()).toEqual({ error: expect.any(String) });
});

test("accepts inclusive date bounds independently and keeps explicit full-range requests equivalent", async () => {
  const full: UsageResponse = await request().json();
  const lower: UsageResponse = await request("?from=2026-10-24").json();
  const upper: UsageResponse = await request("?to=2026-10-14").json();
  expect(lower.meta).toMatchObject({
    startDate: "2026-10-24", endDate: "2026-10-30", reportingDate: "2026-10-30",
    datasetRange: { start: "2026-10-01", end: "2026-10-30" }, previousWindow: null,
  });
  expect(lower.summary.recent).toEqual(full.summary.recent);
  expect(lower.summary.previous.requests).toBeNull();
  expect(lower.insightMessage).toContain("comparison unavailable");
  expect(upper.meta).toMatchObject({
    startDate: "2026-10-01", endDate: "2026-10-14", reportingDate: "2026-10-30",
    recentWindow: { start: "2026-10-08", end: "2026-10-14" },
    previousWindow: { start: "2026-10-01", end: "2026-10-07" },
  });
  expect(upper.daily).toHaveLength(14);
  expect(upper.insights.some(({ service }) => service === "search")).toBe(false);
  expect(await request("?from=2026-10-01&to=2026-10-30").json()).toEqual(full);
});

test("recalculates gaps, aggregates, and quality for a narrow range containing a missing service-day", async () => {
  const query = "from=2026-10-18&to=2026-10-20";
  const gateway: UsageResponse = await request(`?${query}&service=web-gateway`).json();
  const all: UsageResponse = await request(`?${query}`).json();
  expect(gateway.records.map(({ date }) => date)).toEqual(["2026-10-18", "2026-10-20"]);
  expect(gateway.daily[1]).toMatchObject({
    date: "2026-10-19", coverage: { observed: 0, expected: 1 },
    requests: null, errors: null, errorRatePct: null, p95Ms: null, costUsd: null,
  });
  expect(gateway.quality).toMatchObject({
    observed: 2, expected: 3, issues: [{ code: "missing_service_day", date: "2026-10-19" }],
  });
  expect(gateway.summary.recent.coverage).toEqual({ observed: 2, expected: 3 });
  expect(gateway.summary.recent.requests).toBe(gateway.records.reduce((sum, row) => sum + row.requests, 0));
  expect(gateway.serviceBreakdown[0].recent).toEqual(gateway.summary.recent);
  expect(all.daily[1]).toMatchObject({ coverage: { observed: 7, expected: 8 }, requests: expect.any(Number) });
  expect(all.quality).toMatchObject({
    observed: 23, expected: 24, costCoverage: { recorded: 23, excluded: 0 },
    issues: [{ code: "conflicting_duplicate", date: "2026-10-19" }, { code: "missing_service_day", date: "2026-10-19" }],
  });

  const gapOnly: UsageResponse = await request("?service=web-gateway&from=2026-10-19&to=2026-10-19").json();
  expect(gapOnly.records).toEqual([]);
  expect(gapOnly.daily).toEqual([gateway.daily[1]]);
  expect(gapOnly.quality).toMatchObject({ observed: 0, expected: 1, coveragePct: 0 });
  expect(gapOnly.summary.recent).toMatchObject({ requests: null, costUsd: null });
  expect(gapOnly.serviceBreakdown[0].regions).toEqual(gateway.serviceBreakdown[0].regions);
});

test("scopes unavailable measurements and their audit notes to the selected dates", async () => {
  const cost: UsageResponse = await request("?service=search&from=2026-10-09&to=2026-10-09").json();
  expect(cost.summary.recent.costUsd).toBeNull();
  expect(cost.quality).toMatchObject({ costCoverage: { recorded: 0, excluded: 1 }, issues: [{ code: "negative_cost" }] });
  const latency: UsageResponse = await request("?service=auth-api&from=2026-10-15&to=2026-10-15").json();
  expect(latency.daily[0]).toMatchObject({ p95Ms: null, requests: expect.any(Number) });
  expect(latency.quality.issues).toMatchObject([{ code: "missing_latency" }]);
});

test("uses the selected comparison windows and retains the range-wide failure denominator", async () => {
  const range = "from=2026-10-16&to=2026-10-29";
  const all: UsageResponse = await request(`?${range}`).json();
  const search: UsageResponse = await request(`?service=search&${range}`).json();
  expect(search.meta).toMatchObject({
    recentWindow: { start: "2026-10-23", end: "2026-10-29" },
    previousWindow: { start: "2026-10-16", end: "2026-10-22" },
  });
  expect(search.insights[0].comparison).toEqual(search.summary);
  expect(search.insights[0].recentFailures).toMatchObject({ service: search.summary.recent.errors, allServices: all.summary.recent.errors });
});
