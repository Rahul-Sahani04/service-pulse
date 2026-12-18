"use client";

import { useId } from "react";
import { CalendarDays } from "lucide-react";
import { CartesianGrid, Line, LineChart, ReferenceArea, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { DailyPoint, UsageResponse } from "../lib/types";
import { compactNumber, count, formatDay, formatRange, milliseconds, percent, usd } from "./format";

const metrics = {
  errorRatePct: { label: "Error rate", heading: "Weighted error rate", format: (value: number | null) => percent(value, 3), axis: (value: number) => `${value}%` },
  requests: { label: "Requests", heading: "Requests", format: count, axis: compactNumber },
  costUsd: { label: "Spend", heading: "Recorded spend", format: usd, axis: (value: number) => `$${compactNumber(value)}` },
  p95Ms: { label: "P95 latency", heading: "Daily P95 latency", format: milliseconds, axis: (value: number) => `${compactNumber(value)} ms` },
} satisfies Record<string, { label: string; heading: string; format: (value: number | null) => string; axis: (value: number) => string }>;

export type Metric = keyof typeof metrics;
const baselineMetrics: Metric[] = ["errorRatePct", "requests", "costUsd"];
const serviceMetrics: Metric[] = [...baselineMetrics, "p95Ms"];
const chartSize = { width: 760, height: 252 };
const chartMargin = { top: 12, right: 18, bottom: 2, left: 0 };

function coverageLabel(point: DailyPoint, metric: Metric): string {
  if (point[metric] === null) return "Unavailable";
  if (point.coverage.observed < point.coverage.expected) return "Partial coverage";
  if (metric === "costUsd" && point.costCoverage.excluded) return "Partial cost coverage";
  return "Complete service-day coverage";
}

function isPartial(point: DailyPoint, metric: Metric): boolean {
  return point[metric] !== null && (
    point.coverage.observed < point.coverage.expected || (metric === "costUsd" && point.costCoverage.excluded > 0)
  );
}

function PointDot({ cx, cy, payload, metric }: { cx?: number; cy?: number; payload?: DailyPoint; metric: Metric }) {
  if (cx === undefined || cy === undefined || !payload || payload[metric] === null) return null;
  if (isPartial(payload, metric)) return <rect x={cx - 3.5} y={cy - 3.5} width={7} height={7} fill="var(--surface)" stroke="var(--chart-partial)" strokeWidth={1.8} />;
  return <circle cx={cx} cy={cy} r={2.5} fill="var(--surface)" stroke="var(--chart-line)" strokeWidth={1.35} />;
}

export function UsageChart({ data, meta, chosenMetric, onMetricChange }: {
  data: DailyPoint[];
  meta: UsageResponse["meta"];
  chosenMetric: Metric;
  onMetricChange: (metric: Metric) => void;
}) {
  const groupName = useId();
  const available = meta.selectedService ? serviceMetrics : baselineMetrics;
  const metric = available.includes(chosenMetric) ? chosenMetric : "errorRatePct";
  const config = metrics[metric];
  const missing = data.filter((point) => point[metric] === null);
  const partial = data.some((point) => isPartial(point, metric));
  const ticks = data.filter((_, index) => index === 0 || index % 7 === 0 && index < data.length - 4)
    .map(({ date }) => date);
  const lastPoint = data.at(-1);
  if (lastPoint && lastPoint.date !== ticks.at(-1)) ticks.push(lastPoint.date);

  return (
    <section className="panel trend" aria-labelledby="trend-title">
      <div className="trend-header">
        <div>
          <h2 id="trend-title">Daily trend</h2>
          <p><CalendarDays size={14} aria-hidden="true" />{formatRange({ start: meta.startDate, end: meta.endDate })} <span className="trend-scope">{meta.selectedService ?? "All services"}</span></p>
        </div>
        <fieldset className={`segmented${available.length > 3 ? " segmented-wide" : ""}`}>
          <legend className="sr-only">Trend metric</legend>
          {available.map((value) => (
            <label key={value}>
              <input className="sr-only" type="radio" name={groupName} value={value} checked={value === metric}
                onChange={() => onMetricChange(value)} />
              <span>{metrics[value].label}</span>
            </label>
          ))}
        </fieldset>
      </div>

      <div className="chart-content">
        <div className="chart-readout">
          <p className="chart-measure">{config.heading}</p>
          {lastPoint ? (
            <p>
              <time dateTime={lastPoint.date}>{formatDay(lastPoint.date)}</time> <strong>{config.format(lastPoint[metric])}</strong>
              {isPartial(lastPoint, metric) ? <> · {coverageLabel(lastPoint, metric)}</> : null}
            </p>
          ) : null}
        </div>
        {missing.length < data.length ? (
          <div className="chart-height">
            <ResponsiveContainer width="100%" height="100%" initialDimension={chartSize}>
              <LineChart data={data} margin={chartMargin} accessibilityLayer aria-label={`${config.heading} by day`}>
                <CartesianGrid vertical={false} stroke="var(--border)" />
                <XAxis dataKey="date" ticks={ticks} tickFormatter={(date: string) => formatDay(date)} minTickGap={12}
                  tickLine={false} axisLine={{ stroke: "#d6dee9" }} tickMargin={10} tick={{ fill: "#53627a", fontSize: 11 }} />
                <YAxis tickFormatter={config.axis} width={55} tickLine={false} axisLine={false} tickCount={5}
                  domain={[0, "auto"]} tick={{ fill: "#53627a", fontSize: 11 }} />
                {meta.previousWindow ? <ReferenceArea x1={meta.previousWindow.start} x2={meta.previousWindow.end} fill="var(--chart-previous)" stroke="none" /> : null}
                {meta.recentWindow.start !== meta.recentWindow.end ? <ReferenceArea x1={meta.recentWindow.start} x2={meta.recentWindow.end} fill="var(--chart-recent)" stroke="none" /> : null}
                {missing.map(({ date }) => (
                  <ReferenceLine key={date} x={date} stroke="var(--chart-gap)" strokeDasharray="3 4" strokeWidth={1.4} />
                ))}
                <Tooltip filterNull={false} isAnimationActive={false} content={({ active, label }) => {
                  const point = active ? data.find(({ date }) => date === label) : undefined;
                  if (!point) return null;
                  return (
                    <div className="chart-tooltip" role="status">
                      <p>{formatDay(point.date, true)}</p>
                      <strong>{config.format(point[metric])}</strong>
                      <p>{point.coverage.observed}/{point.coverage.expected} service-days · {coverageLabel(point, metric)}</p>
                      {metric === "costUsd" && point.costCoverage.excluded ? <p>{point.costCoverage.excluded} cost records excluded</p> : null}
                    </div>
                  );
                }} />
                <Line type="linear" dataKey={metric} name={config.label} stroke="var(--chart-line)" strokeWidth={2.5}
                  connectNulls={false} isAnimationActive={false} activeDot={{ r: 5 }}
                  dot={<PointDot metric={metric} />} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        ) : <div className="chart-empty">No {config.label.toLowerCase()} measurements are available for this range.</div>}
      </div>

      <div className="trend-footer">
        <ul className="chart-key" aria-label="Chart key">
          {meta.previousWindow ? <li><span className="key-previous" aria-hidden="true" />Previous · {formatRange(meta.previousWindow)}</li> : null}
          <li>{meta.recentWindow.start !== meta.recentWindow.end ? <span className="key-recent" aria-hidden="true" /> : null}Recent · {formatRange(meta.recentWindow)}</li>
          {partial ? <li><span className="key-partial" aria-hidden="true" />Partial coverage</li> : null}
          {missing.length ? <li><span className="key-missing" aria-hidden="true" />Unavailable {missing.length === 1 ? formatDay(missing[0].date) : `(${missing.length} dates)`}</li> : null}
        </ul>
        <details className="daily-data">
          <summary>Daily values</summary>
          <div className="table-scroll" tabIndex={0} role="region" aria-label="Daily values table">
            <table>
              <caption className="sr-only">{config.heading} by date and coverage</caption>
              <thead><tr><th scope="col">Date</th><th scope="col">{config.heading}</th><th scope="col">Coverage</th></tr></thead>
              <tbody>
                {data.map((point) => (
                  <tr key={point.date}>
                    <th scope="row"><time dateTime={point.date}>{formatDay(point.date)}</time></th>
                    <td>{config.format(point[metric])}</td>
                    <td>{point.coverage.observed}/{point.coverage.expected} service-days · {coverageLabel(point, metric)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </div>
    </section>
  );
}
