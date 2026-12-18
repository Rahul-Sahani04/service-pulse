import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, test, vi } from "vitest";
import { GET } from "../app/api/usage/route";
import { DateRangeFilter } from "../components/date-range-filter";
import { getDashboardSearch, readDashboardFilters, subscribeToDashboardUrl, writeDashboardFilters } from "../lib/dashboard-filters";
import type { UsageResponse } from "../lib/types";

afterEach(() => vi.unstubAllGlobals());

function mockHistory(initial: string) {
  const events = new EventTarget();
  const entries = [new URL(initial)];
  let index = 0;
  const history = {
    pushState: vi.fn((_state: unknown, _title: string, url: URL) => {
      entries.splice(index + 1, entries.length, url);
      index++;
    }),
    replaceState: vi.fn((_state: unknown, _title: string, url: URL) => {
      entries[index] = url;
    }),
    go: (step: number) => {
      index += step;
      events.dispatchEvent(new Event("popstate"));
    },
  };
  vi.stubGlobal("window", {
    get location() { return entries[index]; }, history,
    addEventListener: events.addEventListener.bind(events),
    removeEventListener: events.removeEventListener.bind(events),
    dispatchEvent: events.dispatchEvent.bind(events),
  });
  return history;
}

test("shares exact dates, the selected preset and table search without sending table search to the API", async () => {
  mockHistory("http://localhost/?ref=report#dashboard");
  const range = { start: "2026-10-17", end: "2026-10-30" };
  writeDashboardFilters({ service: "search", dates: { preset: "14", range } });
  const before = readDashboardFilters(getDashboardSearch());
  writeDashboardFilters({ tableSearch: "AP + East" }, true);
  const restored = readDashboardFilters(new URL(window.location.href).search);
  expect(restored).toEqual({ ...before, service: "search", range, datePreset: "14", tableSearch: "AP + East" });
  expect(window.location.hash).toBe("#dashboard");
  expect(new URLSearchParams(window.location.search).get("ref")).toBe("report");

  const response = GET(new Request(`http://localhost/api/usage?${restored.usageQuery}`));
  expect(response.status).toBe(200);
  const report: UsageResponse = await response.json();
  expect(report.meta).toMatchObject({ selectedService: "search", startDate: range.start, endDate: range.end });
  expect(report.serviceBreakdown).toMatchObject([{ service: "search" }]);
});

test("restores prior service and dates via history without adding entries for search keystrokes", () => {
  const history = mockHistory("http://localhost/");
  const listener = vi.fn();
  const unsubscribe = subscribeToDashboardUrl(listener);
  writeDashboardFilters({ service: "web-gateway" });
  writeDashboardFilters({ dates: { preset: "custom", range: { start: "2026-10-19", end: "2026-10-19" } } });
  writeDashboardFilters({ tableSearch: "e" }, true);
  writeDashboardFilters({ tableSearch: "eu" }, true);
  expect(history.pushState).toHaveBeenCalledTimes(2);
  expect(history.replaceState).toHaveBeenCalledTimes(2);

  history.go(-1);
  expect(readDashboardFilters(getDashboardSearch())).toMatchObject({ service: "web-gateway", datePreset: "all", tableSearch: "" });
  history.go(1);
  expect(readDashboardFilters(getDashboardSearch())).toMatchObject({ service: "web-gateway", datePreset: "custom", tableSearch: "eu" });
  expect(listener).toHaveBeenCalledTimes(6);

  unsubscribe();
  writeDashboardFilters({ tableSearch: "" }, true);
  expect(new URLSearchParams(getDashboardSearch()).has("q")).toBe(false);
  expect(listener).toHaveBeenCalledTimes(6);
});

test("restores custom inputs and keeps incomplete or invalid date bounds safe to render", () => {
  const custom = readDashboardFilters("?from=2026-10-19&to=2026-10-20");
  const html = renderToStaticMarkup(createElement(DateRangeFilter, {
    appliedPreset: custom.datePreset, range: custom.range ?? undefined,
    bounds: { start: "2026-10-01", end: "2026-10-30" }, onChange: () => {},
  }));
  expect(html).toContain('value="custom" selected=""');
  expect(html).toContain('name="from"');
  expect(html).toContain('value="2026-10-19"');
  expect(html).toContain('value="2026-10-20"');

  const partial = readDashboardFilters("?from=2026-10-19");
  expect(GET(new Request(`http://localhost/api/usage?${partial.usageQuery}`)).status).toBe(200);
  const invalid = readDashboardFilters("?from=2026-02-30&to=2026-10-20");
  expect(invalid.range).toBeNull();
  expect(GET(new Request(`http://localhost/api/usage?${invalid.usageQuery}`)).status).toBe(400);
});
