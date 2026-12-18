import { expect, test } from "vitest";
import raw from "../data/service-usage.json";
import { cleanUsage } from "../lib/clean-data";

const fixture = cleanUsage(raw);
const payment = raw.find((row) => row.date === "2026-10-19" && row.service === "payments-api")!;

test("matches the PRD dataset audit and retains the canonical payments record", () => {
  expect(raw).toHaveLength(241);
  expect(fixture.rows).toHaveLength(239);
  expect(fixture.range).toEqual({ start: "2026-10-01", end: "2026-10-30" });
  expect(fixture.services).toEqual([
    "auth-api", "ledger", "media-resize", "notifications", "payments-api", "reports", "search", "web-gateway",
  ]);
  expect([...new Set(fixture.rows.map((row) => row.region))].sort()).toEqual([
    "ap-south-1", "ap-southeast-1", "eu-west-1", "us-east-1",
  ]);
  expect(fixture.rows.filter((row) => row.date === "2026-10-12" && row.service === "payments-api")).toHaveLength(1);
  expect(fixture.issues.filter((issue) => issue.code === "exact_duplicate")).toMatchObject([
    { service: "payments-api", date: "2026-10-12" },
  ]);

  const reverse = cleanUsage([...raw].reverse());
  expect(reverse.rows).toEqual(fixture.rows);
  expect(fixture.rows.filter((row) => row.date === "2026-10-19" && row.service === "payments-api")).toEqual([payment]);
  expect(fixture.issues.filter((issue) => issue.code === "conflicting_duplicate")).toMatchObject([{
    service: "payments-api",
    date: "2026-10-19",
    originalValues: {
      ambiguous: false,
      candidates: [
        { service: "payments-api", requests: 95398, p95_ms: 183 },
        { service: "Payments-API", requests: 588035, p95_ms: 46 },
      ],
    },
  }]);
});

test("audits missing days, null latency and negative costs without losing other measurements", () => {
  expect(fixture.issues.filter((issue) => issue.code === "missing_service_day")).toMatchObject([
    { service: "web-gateway", date: "2026-10-19" },
  ]);
  expect(fixture.rows.some((row) => row.service === "web-gateway" && row.date === "2026-10-19")).toBe(false);

  expect(fixture.issues.filter((issue) => issue.code === "missing_latency")).toMatchObject([
    { service: "media-resize", date: "2026-10-05" },
    { service: "auth-api", date: "2026-10-15" },
  ]);
  for (const row of raw.filter((record) => record.p95_ms === null)) {
    expect(fixture.rows).toContainEqual(row);
  }

  expect(fixture.issues.filter((issue) => issue.code === "negative_cost")).toMatchObject([
    { service: "search", date: "2026-10-09", originalValues: { cost_usd: -130.28 } },
  ]);
  const negativeCost = raw.find((row) => row.cost_usd < 0)!;
  expect(fixture.rows).toContainEqual({ ...negativeCost, cost_usd: null });
  const searchSpike = raw.find((row) => row.service === "search" && row.date === "2026-10-30")!;
  expect(fixture.rows).toContainEqual(searchSpike);
});

test("normalizes names, preserves separate regions and audits unresolved conflicts", () => {
  const first = { ...payment, service: " Payments-API ", requests: 600 };
  const second = { ...payment, requests: 700 };
  const result = cleanUsage([first, second]);
  expect(result.rows).toEqual([{ ...first, service: "payments-api" }]);
  expect(result.issues).toMatchObject([{
    code: "conflicting_duplicate",
    originalValues: { keptSourceIndex: 0, ambiguous: true },
  }]);

  const otherRegion = { ...payment, region: "us-east-1" };
  expect(cleanUsage([payment, otherRegion]).rows).toEqual([payment, otherRegion]);
});

test("rejects invalid identities or counters and keeps valid metrics from partially invalid rows", () => {
  const result = cleanUsage([
    { ...payment, date: "2026-02-29" },
    { ...payment, date: "2026-10-02\n" },
    { ...payment, service: "  " },
    { ...payment, region: 42 },
    { ...payment, requests: -1 },
    { ...payment, requests: Number.POSITIVE_INFINITY },
    { ...payment, requests: payment.requests + 0.5 },
    { ...payment, errors: payment.requests + 1 },
    { ...payment, p95_ms: -1, cost_usd: "25" },
  ]);
  expect(result.rows).toEqual([{ ...payment, p95_ms: null, cost_usd: null }]);
  expect(result.issues.filter((issue) => issue.code === "invalid_row")).toHaveLength(8);
  expect(result.issues).toEqual(expect.arrayContaining([
    expect.objectContaining({ code: "invalid_latency", originalValues: { p95_ms: -1 } }),
    expect.objectContaining({ code: "invalid_cost", originalValues: { cost_usd: "25" } }),
  ]));
});

test("anchors the snapshot to identified rows while auditing an identified day with bad counters", () => {
  const result = cleanUsage([
    { ...payment, date: "2026-10-18", requests: -1 },
    payment,
    { ...payment, date: "2027-01-01", service: " " },
  ]);

  expect(result.range).toEqual({ start: "2026-10-18", end: "2026-10-19" });
  expect(result.rows).toEqual([payment]);
  expect(result.issues.filter((issue) => issue.code === "missing_service_day")).toMatchObject([
    { date: "2026-10-18", service: "payments-api" },
  ]);
  expect(result.issues).toContainEqual(expect.objectContaining({
    code: "invalid_row", date: "2027-01-01", service: null,
  }));
});
