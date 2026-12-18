import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { GET } from "../app/api/usage/route";
import { ServiceTable } from "../components/service-table";
import { filterServiceRows } from "../lib/service-search";
import type { UsageResponse } from "../lib/types";

async function usage(query = ""): Promise<UsageResponse> {
  return GET(new Request(`http://localhost/api/usage${query}`)).json();
}

test("matches partial names and regions regardless of capitalization and surrounding whitespace", async () => {
  const { serviceBreakdown: rows } = await usage();
  expect(filterServiceRows(rows, "  WAY ").map(({ service }) => service)).toEqual(["web-gateway"]);
  const regionMatches = filterServiceRows(rows, "EAST-1");
  expect(regionMatches.length).toBeGreaterThan(1);
  expect(regionMatches.every(({ regions }) => regions.some((region) => region.includes("east-1")))).toBe(true);
  expect(filterServiceRows(rows, " \t ")).toEqual(rows);
  expect(filterServiceRows(rows, "unlikely-service-or-region")).toEqual([]);
});

test("searches only services returned for the active filters and renders clear and empty states", async () => {
  const report = await usage("?service=web-gateway&from=2026-10-19&to=2026-10-19");
  const { serviceBreakdown: rows, meta, quality } = report;
  const renderSearch = (search: string) => renderToStaticMarkup(createElement(ServiceTable, {
    rows, issues: quality.issues, recent: meta.recentWindow, previous: meta.previousWindow,
    search, selectedService: meta.selectedService, onSelect: () => {}, onSearch: () => {},
  }));
  const empty = renderSearch("search");
  expect(empty).toContain("No services match your search in this selection.");
  expect(empty).toContain("Clear search");
  expect(empty).toContain("Search filters table rows only.");
  expect(empty).not.toContain("<table");
  const matching = renderSearch(rows[0].regions[0].toUpperCase());
  expect(matching).toContain("Showing 1 of 1 service.");
  expect(matching).toContain("web-gateway");
  expect(matching).toContain("Change unavailable");
  const cleared = renderSearch("");
  expect(cleared).toContain("web-gateway");
  expect(cleared).not.toContain("Clear search");
  expect(report.summary.recent.coverage).toEqual({ observed: 0, expected: 1 });
});
