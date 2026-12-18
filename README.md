# ServicePulse

ServicePulse is a read-only dashboard for reviewing a historical service-usage snapshot. It highlights deterioration, compares requests, weighted error rate, and recorded spend, and shows where data quality affects those comparisons.

## Screenshots

### Service overview

![ServicePulse service overview](screenshots/ServicePulse-Service-Overview.png)

### Service overview with filters

![ServicePulse service overview with filters applied](screenshots/ServicePulse-Service-Overview-With-Filters.png)

## Run locally

Use Node.js 24.x and npm.

```sh
npm ci && npm run dev
```

Open ServicePulse at `http://localhost:3000`. For a production run on a Node host, install from the lockfile with `npm ci`, then run `npm run build && npm run start`. The app uses the bundled dataset and requires no credentials or environment variables.

## How it works

- Pure TypeScript functions in `lib/` clean the fixture and compute all metrics. The dashboard consumes the API with Tailwind CSS, Recharts, and native controls for filtering and expanding details. Development and production builds use webpack.
- Last 7 days and Last 14 days end on the latest date in the dataset. All 30 days restores the full snapshot. Custom range accepts inclusive dates within the snapshot. The service and date filters apply to the trend, headline metrics, table, insights, and data-quality details.
- Headline metrics use up to seven calendar days ending on the selected end date. A comparison requires an equally long preceding period within the selection. With fewer than 14 selected days, changes are unavailable. The weighted error rate divides observed errors by observed requests. Its change is measured in percentage points. Requests and recorded spend use relative percent changes.
- Table search matches partial service names and regions, ignoring capitalization. It filters the displayed rows after the service and date filters are applied. Dashboard metrics and insights use the selected service and dates.
- The dashboard URL carries the selected service, applied dates, and table search. Copy the URL to share the same view or refresh to resume it. Back and Forward restore service and date selections. Typing in the table search updates the current history entry.

## Usage API

`GET /api/usage` returns the full snapshot by default. Pass `service=all` for the same response or choose a service from `meta.services`. Optional `from` and `to` accept inclusive ISO calendar dates (`YYYY-MM-DD`) and can be combined with `service`. Each omitted date defaults to the corresponding dataset boundary.

```text
GET /api/usage?service=search&from=2026-10-17&to=2026-10-30
```

Invalid dates, reversed ranges, out-of-bounds dates, unknown services and repeated filter parameters return HTTP 400. `meta.startDate` and `meta.endDate` describe the returned range, `meta.datasetRange` holds the full snapshot bounds, and `meta.reportingDate` stays anchored to the dataset end. `meta.previousWindow` is `null` when there is no comparable date window. Previous summary metrics and changes are then `null`.

## Data handling

The supplied fixture stays in `data/service-usage.json`. Cleaning trims and lowercases service names and groups records by service, date, and region. Identical records count once. Conflicts prefer the spelling observed on a majority of uncontested keys. If that does not resolve the conflict, the first source row wins and the audit records the ambiguity and alternatives.

Rows with invalid identities or counters are rejected and audited. An identifiable day with rejected counters still counts toward expected coverage. Missing days and unavailable measurements appear as chart gaps. Partial days carry their observed and expected service-day counts. Negative costs are excluded from recorded spend and retained in the audit because they may be credits. Missing or invalid latency leaves requests, errors, and cost usable. Shorter selections show dated audit issues within the selected range. The full snapshot includes issues without an attributable date.

## Insights and limits

A service needs at least five observed request-days in each window for an insight. Deterioration means a rise of at least 0.25 percentage points in weighted error rate or an increase of at least 50% and 50 ms in median daily P95. Latency also needs five P95 observations in each window from the same region. Insights rank by error-rate increase, then by latency increase. Recent failure share uses all services during the same recent window as the denominator.

In the default view, **Needs attention** surfaces `search`. Its weighted error rate rose from 0.841% to 2.695%, and it accounted for 67.3% of failures from October 24–30. The panel points the operator to that week’s error logs and latency traces.

This is a fixed snapshot. Duplicate precedence is provisional, and missing data can limit comparisons. The daily P95 and its period median describe one service in one region. The available data cannot reconstruct an overall P95. Insight thresholds are heuristics and do not establish cause or service health.

## What I’d change next

I’d ask the data producer to include a revision ID for each usage record and identify billing adjustments explicitly. That would let the dashboard recognize corrections and credits without relying on service-name spelling or the sign of a charge.

## Checks

```sh
npm test
npm run typecheck
npm run lint
npm run build
```

Vitest checks the real fixture against the PRD totals and covers duplicates, gaps, insight thresholds, date-window calculations, HTTP validation, and table search.
