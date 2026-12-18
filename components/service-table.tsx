import { useRef, useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronRight, Info, Search } from "lucide-react";
import { filterServiceRows } from "../lib/service-search";
import type { DateRange, QualityIssue, ServiceSummary } from "../lib/types";
import { formatRange, milliseconds, percent, usd } from "./format";
import { Change } from "./metric-card";

const columns = {
  errorRate: { label: "Error rate", value: (row: ServiceSummary) => row.recent.errorRatePct },
  change: { label: "Period change", value: (row: ServiceSummary) => row.changes.errorRatePp },
  latency: { label: "Median daily P95", value: (row: ServiceSummary) => row.recent.medianDailyP95Ms },
  spend: { label: "Spend", value: (row: ServiceSummary) => row.recent.costUsd },
};

type SortColumn = keyof typeof columns;
const sortColumns = Object.keys(columns) as SortColumn[];

export function ServiceTable({ rows, issues, recent, previous, selectedService, search, onSearch, onSelect }: {
  rows: ServiceSummary[];
  issues: QualityIssue[];
  recent: DateRange;
  previous: DateRange | null;
  selectedService: string | null;
  search: string;
  onSearch: (search: string) => void;
  onSelect: (service: string) => void;
}) {
  const [sort, setSort] = useState<{ column: SortColumn; direction: "ascending" | "descending" }>({
    column: "change", direction: "descending",
  });
  const searchInput = useRef<HTMLInputElement>(null);
  const ordered = filterServiceRows(rows, search).toSorted((a, b) => {
    const left = columns[sort.column].value(a);
    const right = columns[sort.column].value(b);
    if (left === right) return a.service.localeCompare(b.service);
    if (left === null) return 1;
    if (right === null) return -1;
    return sort.direction === "ascending" ? left - right : right - left;
  });
  const noteCounts = new Map<string, number>();
  for (const { service } of issues) {
    if (service) noteCounts.set(service, (noteCounts.get(service) ?? 0) + 1);
  }
  const hasQuery = search.trim().length > 0;
  return (
    <section className="panel" aria-labelledby="service-title">
      <div className="section-heading panel-heading">
        <h2 id="service-title">Service comparison</h2>
        <p>{formatRange(recent)}{previous ? ` vs ${formatRange(previous)}` : " · Comparison unavailable"}</p>
      </div>
      <div className="table-search" role="search" aria-label="Service comparison">
        <div className="table-search-fields">
          <label className="filter-field">
            <span>Search services or regions</span>
            <span className="search-shell">
              <Search size={16} aria-hidden="true" />
              <input ref={searchInput} type="search" value={search} onChange={(event) => onSearch(event.target.value)}
                aria-describedby="service-search-help" />
            </span>
          </label>
          {search ? <button type="button" className="action" onClick={() => {
            onSearch("");
            searchInput.current?.focus();
          }}>Clear search</button> : null}
        </div>
        <p id="service-search-help">Search filters table rows only. Dashboard metrics use the selected service and dates.</p>
        <p role="status" aria-atomic="true">
          {hasQuery && (ordered.length
            ? `Showing ${ordered.length} of ${rows.length} ${rows.length === 1 ? "service" : "services"}.`
            : "No services match your search in this selection.")}
        </p>
      </div>
      {ordered.length ? (
        <>
          <p className="service-scroll-hint">Scroll for more columns.</p>
          <div className="table-scroll" tabIndex={0} role="region" aria-label="Service comparison table">
            <table className="service-table">
              <caption className="sr-only">Service metrics for {formatRange(recent, true)}</caption>
              <thead>
                <tr>
                  <th scope="col">Service</th>
                  {sortColumns.map((column) => {
                    const active = sort.column === column;
                    const Icon = active ? (sort.direction === "ascending" ? ArrowUp : ArrowDown) : ArrowUpDown;
                    return (
                      <th key={column} scope="col" aria-sort={active ? sort.direction : undefined}>
                        <button type="button" className="sort-button" onClick={() => setSort((current) => ({
                          column, direction: current.column === column && current.direction === "descending" ? "ascending" : "descending",
                        }))}>
                          {columns[column].label}<Icon size={13} aria-hidden="true" />
                        </button>
                      </th>
                    );
                  })}
                  <th scope="col">Data notes</th>
                </tr>
              </thead>
              <tbody>
                {ordered.map((row) => {
                  const notes = noteCounts.get(row.service) ?? 0;
                  const partial = row.recent.coverage.observed < row.recent.coverage.expected || (previous !== null && !row.coverageComplete);
                  return (
                    <tr key={row.service}>
                      <th scope="row">
                        {selectedService === row.service ? <span className="service-name">{row.service}</span> : (
                          <button type="button" className="text-action service-name" onClick={() => onSelect(row.service)} aria-label={`Filter to ${row.service}`}>
                            {row.service}<ChevronRight size={13} aria-hidden="true" />
                          </button>
                        )}
                        <span className="service-region">{row.regions.join(", ") || "Region unavailable"}</span>
                      </th>
                      <td>{percent(row.recent.errorRatePct, 3)}</td>
                      <td><Change value={row.changes.errorRatePp} unit=" pp" indicateDeterioration /></td>
                      <td>{milliseconds(row.recent.medianDailyP95Ms)}</td>
                      <td>{usd(row.recent.costUsd)}</td>
                      <td>{partial ? (
                        <span className="table-note"><Info size={13} aria-hidden="true" />{row.recent.coverage.observed ? "Partial coverage" : "No recent coverage"}{notes ? ` · ${notes} ${notes === 1 ? "issue" : "issues"}` : ""}</span>
                      ) : notes ? `${notes} ${notes === 1 ? "issue" : "issues"}` : <span className="muted">None</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      ) : !hasQuery ? <p className="panel-heading muted">There are no services to compare in this selection.</p> : null}
    </section>
  );
}
