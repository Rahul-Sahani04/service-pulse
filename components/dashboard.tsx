"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Activity, AlertCircle, CalendarDays, ChevronDown, Filter, LoaderCircle, RotateCcw, Server } from "lucide-react";
import { getDashboardSearch, readDashboardFilters, subscribeToDashboardUrl, writeDashboardFilters } from "../lib/dashboard-filters";
import type { UsageResponse } from "../lib/types";
import { AttentionPanel } from "./attention-panel";
import { DateRangeFilter } from "./date-range-filter";
import { formatRange } from "./format";
import { Metrics } from "./metric-card";
import { QualityDetails } from "./quality-details";
import { ServiceTable } from "./service-table";
import type { Metric } from "./usage-chart";

const UsageChart = dynamic(() => import("./usage-chart").then((module) => module.UsageChart), {
  ssr: false,
  loading: () => <div className="panel chart-placeholder" role="status">Loading daily trend…</div>,
});

const getServerSearch = () => null;

type Result =
  | { request: string; data: UsageResponse; error?: never; invalidFilters?: never }
  | { request: string; data?: never; error: string; invalidFilters?: boolean };

export function Dashboard() {
  const search = useSyncExternalStore(subscribeToDashboardUrl, getDashboardSearch, getServerSearch);
  const { usageQuery, service, range, datePreset, tableSearch } = readDashboardFilters(search ?? "");
  const ready = search !== null;
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<Result>();
  const [lastMeta, setLastMeta] = useState<UsageResponse["meta"]>();
  const [chartMetric, setChartMetric] = useState<Metric>("errorRatePct");
  const serviceSelect = useRef<HTMLSelectElement>(null);
  const request = `${attempt}:${usageQuery}`;
  const current = result?.request === request ? result : undefined;
  const data = current?.data;
  const error = current?.error;
  const loading = !current;

  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();

    async function loadUsage() {
      try {
        const url = usageQuery ? `/api/usage?${usageQuery}` : "/api/usage";
        const response = await fetch(url, { signal: controller.signal });
        if (response.status === 400) {
          const { error }: { error: string } = await response.json();
          if (!controller.signal.aborted) setResult({ request, error, invalidFilters: true });
          return;
        }
        if (!response.ok) throw new Error(`Request failed (HTTP ${response.status}).`);
        const report: UsageResponse = await response.json();
        if (controller.signal.aborted) return;
        setLastMeta(report.meta);
        setResult({ request, data: report });
      } catch (error) {
        if (controller.signal.aborted) return;
        setResult({ request, error: error instanceof Error ? error.message : "The request failed." });
      }
    }

    void loadUsage();
    return () => controller.abort();
  }, [ready, request, usageQuery]);

  function selectService(nextService: string, focusFilter = false) {
    if (nextService === service) return;
    if (focusFilter) serviceSelect.current?.focus();
    writeDashboardFilters({ service: nextService });
  }

  const selectedRange = data ? { start: data.meta.startDate, end: data.meta.endDate }
    : range ?? (datePreset === "all" ? lastMeta?.datasetRange : undefined);
  return (
    <>
      <a className="skip-link" href="#dashboard">Skip to dashboard</a>
      <header className="masthead">
        <div className="frame flex min-h-16 items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="brand-mark"><Activity size={21} strokeWidth={2.2} aria-hidden="true" /></span>
            <span className="brand-name">ServicePulse</span>
          </div>
          <span className="snapshot">Historical snapshot</span>
        </div>
      </header>

      <main id="dashboard" tabIndex={-1} className="frame dashboard">
        <div className="overview-heading">
          <div>
            <h1>Service overview</h1>
            <p className="reporting-date">
              <CalendarDays size={15} aria-hidden="true" />
              {selectedRange ? `Selected dates ${formatRange(selectedRange, true)}`
                : error ? "Snapshot dates unavailable" : "Snapshot dates pending"}
            </p>
          </div>
          <div className="dashboard-filters">
            <label className="filter-field service-filter">
              <span>Service</span>
              <span className="select-shell">
                <Filter size={16} className="select-leading" aria-hidden="true" />
                <select ref={serviceSelect} value={service} onChange={(event) => selectService(event.target.value)} disabled={!lastMeta}>
                  <option value="all">All services</option>
                  {lastMeta?.services.map((service) => <option key={service} value={service}>{service}</option>)}
                </select>
                <ChevronDown size={15} className="select-chevron" aria-hidden="true" />
              </span>
            </label>
            <DateRangeFilter bounds={lastMeta?.datasetRange} range={selectedRange} appliedPreset={datePreset}
              onChange={(preset, range) => writeDashboardFilters({ dates: { preset, range } })} />
          </div>
        </div>

        <p className="sr-only" role="status" aria-atomic="true">
          {loading ? "Loading service usage." : data && selectedRange
            ? `Showing ${data.meta.selectedService ?? "all services"} for ${formatRange(selectedRange, true)}.` : ""}
        </p>
        <div className="dashboard-sections" aria-busy={loading}>
          {loading ? <LoadingDashboard /> : null}
          {error ? (
            <div className="panel state-panel" role="alert">
              <AlertCircle aria-hidden="true" size={23} />
              <div><h2>Couldn’t load usage</h2><p>{error}</p></div>
              <button className="action" onClick={() => {
                if (current?.invalidFilters) writeDashboardFilters({ service: "all", dates: { preset: "all", range: null }, tableSearch: "" }, true);
                else setAttempt((previous) => previous + 1);
              }}>
                <RotateCcw size={15} aria-hidden="true" /> {current?.invalidFilters ? "Reset filters" : "Retry"}
              </button>
            </div>
          ) : null}
          {data && !data.records.length ? (
            <div className="panel state-panel">
              <Server aria-hidden="true" size={23} />
              <div><h2>No usage records</h2><p>There are no usable records for this selection.</p></div>
              {service !== "all" ? <button className="action" onClick={() => selectService("all", true)}>Show all services</button> : null}
            </div>
          ) : null}
          {data ? (
            <>
              <AttentionPanel insights={data.insights} message={data.insightMessage} onSelect={(service) => selectService(service, true)}
                selectedService={data.meta.selectedService} recent={data.meta.recentWindow} previous={data.meta.previousWindow} />
              <Metrics summary={data.summary} recent={data.meta.recentWindow} previous={data.meta.previousWindow} />
              <UsageChart data={data.daily} meta={data.meta} chosenMetric={chartMetric} onMetricChange={setChartMetric} />
              <ServiceTable rows={data.serviceBreakdown} issues={data.quality.issues} recent={data.meta.recentWindow}
                previous={data.meta.previousWindow} search={tableSearch}
                onSearch={(tableSearch) => writeDashboardFilters({ tableSearch }, true)}
                onSelect={(service) => selectService(service, true)} selectedService={data.meta.selectedService} />
            </>
          ) : null}
          {data ? <QualityDetails quality={data.quality} /> : null}
        </div>
      </main>
    </>
  );
}

function LoadingDashboard() {
  return (
    <div className="grid gap-6">
      <div className="panel state-panel">
        <LoaderCircle className="motion-safe:animate-spin" size={21} aria-hidden="true" />
        <div><h2>Loading service usage</h2></div>
      </div>
      <div aria-hidden="true" className="panel loading-kpis">
        <span /><span /><span />
      </div>
      <div aria-hidden="true" className="panel chart-placeholder" />
    </div>
  );
}
