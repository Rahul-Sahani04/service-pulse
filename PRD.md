# ServicePulse — Product Requirements Document

**Status:** Proposed implementation baseline  
**Date:** 18 December 2026  
**Context:** ID8NXT full-stack take-home (approximately 60 minutes)

## 1. Product definition

ServicePulse is a read-only operations dashboard for the first ten minutes of an operations lead's day. It turns the supplied 30-day service-usage snapshot into a prioritized, explainable view of what changed, what warrants investigation, and whether the data can be trusted.

**Primary user:** An operations lead monitoring eight services across four regions.  
**Job to be done:** "When I open this page, help me identify which service deserves attention, why, and how it compares with its recent baseline."

Success is the ability to identify the biggest deterioration and inspect its evidence in under one minute, without reading the raw JSON.

## 2. Scope

| Priority | Requirement |
| --- | --- |
| P0 | Small JSON API and a responsive dashboard consuming its results. |
| P0 | Three decision-useful metrics: requests, request-weighted error rate and recorded USD cost, including comparison windows and coverage. |
| P0 | All-services/specific-service selector that updates metrics, trend, service overview and quality details. |
| P0 | Reproducible data cleaning with visible quality notes, missing values treated as unknown, and explicit duplicate policy. |
| P1 | Automatically detect deterioration using recent versus previous seven-day windows; show observed evidence and suggest investigation. |
| P1 | Unit tests for cleaning and analytics, including the actual dataset regression. |
| P2 | Date-range filter and service search only after P0/P1 work and the production build passes. |

**Non-goals:** Authentication, user accounts, notifications, persisted alerts, live monitoring, external APIs, AI chat, database, multi-page navigation, and mathematical reconstruction of a global P95 from daily P95 values. This is a historical snapshot, not a real-time status monitor.

## 3. Input and audit

Source: supplied `service-usage.json`, preserved unmodified under `data/`.

Schema: date (ISO YYYY-MM-DD), service, region, requests, errors, p95_ms (nullable), cost_usd.

- 241 raw rows; 30 dates from 2026-10-01 to 2026-10-30 inclusive.
- Eight normalized services; four regions: ap-south-1, ap-southeast-1, eu-west-1, us-east-1.
- 239 distinct service/date/region records after resolving two duplicate keys; 240 expected service-days. Coverage 99.58%.
- Exact duplicate: payments-api on 2026-10-12.
- Conflicting duplicate: payments-api versus Payments-API on 2026-10-19 (95,398 vs 588,035 requests; 183 vs 46 ms P95). Canonical name policy is provisional, not independent verification.
- Missing web-gateway day: 2026-10-19.
- Null P95: media-resize on 2026-10-05 and auth-api on 2026-10-15.
- Negative search cost on 2026-10-09: -130.28 USD. Could be invalid or a credit; meaning unknown.
- Search latency and errors deteriorate progressively in the final ten days. Genuine performance signals must not be discarded.

## 4. Data handling contract

Keep pure, independently testable functions: `cleanUsage(raw)`, `summarizeUsage(rows, range)`, `buildTrend(rows, range)`, and `detectInsights(rows, comparisonRange)`.

1. Validate required scalar fields; strict ISO calendar dates, finite nonnegative requests/errors, integer counts, errors <= requests, nonnegative finite or null latency. Invalid values are flagged. For unsupported rows with invalid identity/counters, keep a rejection reason rather than fabricate an aggregate.
2. Normalize service names via trim and lowercase. Group by normalized service + date + region.
3. Identical duplicates retain one row. On conflicting records, prefer the row whose original name equals the consistently observed canonical spelling; if unresolved, choose first source row deterministically and flag ambiguity. Preserve conflicting values in the audit report. Never sum duplicates.
4. Missing service/date combinations remain absent in cleaned rows, but are represented as explicit null points when building the date series. Do not impute zero. In all-services trends, aggregate observed service-days and clearly mark partially covered days.
5. Missing P95 remains null, and is excluded solely from latency calculations. Requests/errors/cost stay usable.
6. Negative cost remains accessible as the original value in the quality issue, but is excluded from reported spend in the cleaned metric (null). Display cost coverage/count of excluded values, and explain the possibility of a credit.
7. Preserve real spikes and deterioration. Flag suspicious records and degraded services without removing their valid measurements.
8. Return structured issues including date, service, code, explanation and, where useful, original values. Coverage is observed distinct service-days / expected service-days. The service/region mapping in this fixture is one fixed region per service; don't generalize P95 across regions.

## 5. Metrics and analysis

Dashboard default: full 30-day trend context ending October 30; headline metrics use latest seven dates (Oct 24–30) versus immediately preceding seven dates (Oct 17–23). Anchor all calculations to the maximum dataset date, not today's wall clock.

| Metric | Formula | Latest 7 days (all) | Prior 7 days (all) |
| --- | --- | ---: | ---: |
| Requests | Sum of observed requests | 10,454,127 | 9,890,466 |
| Error rate | 100 × sum(errors) / sum(requests) | 0.59933% | 0.34774% |
| Recorded spend | Sum of valid non-null cost | $3,974.71 | $3,776.71 |
| Coverage | Observed/expected service-days | 56/56 | 55/56 |

Use percentage-point changes for error rates, relative percent changes for requests and cost. Do not assert a complete comparison when coverage differs. If no valid values exist, display unavailable rather than zero. If a denominator is zero, display unavailable. Avoid claiming that a median of daily P95 observations is the period's true aggregate percentile.

Suggested insight algorithm:
- Compare each service's request-weighted error rate and median daily P95 with the immediately previous window.
- Require at least five observed request-days for each window; use latency only with at least five non-null P95 observations in each.
- Flag a service if error rate rises by at least 0.25 percentage points, or median daily P95 rises by at least 50% and 50 ms. These are provisional heuristic thresholds, not production SLOs.
- Rank flagged services by error-rate percentage-point increase, then latency increase; present a concise sentence of evidence and recommended investigation. If none qualify, explicitly say no service met the configured thresholds, not that every service is healthy.
- Show the service share of all recent failures where useful; never treat correlation as cause.

**Expected first finding:** search error rate 0.84051% → 2.69508% (+1.85457 pp); median daily P95 264 → 1,102 ms. The service contributed 42,156 of 62,655 recent errors (67.3%).

## 6. Experience and design

Single-page layout, no decorative sidebar or empty nav. Light neutral canvas, strong typography, restrained neutral panels, red/orange reserved for genuine degraded signals, quiet green for improvements, tabular numeric alignment. No gradients, illustrations, excessive cards or dense ornamental content.

Desktop reading order:
1. Product identity, historical data date range and service filter.
2. Needs-attention panel: service name, error/latency changes, a short action (investigate), and evidence. No invented root cause.
3. Three compact KPI cards with explicit latest-versus-previous windows and quality warning when coverage differs.
4. A full-width, 30-day daily error-rate trend. Metric toggle (requests, error rate, P95 for a selected service, cost) if time permits. All-service P95 must be omitted or explicitly labeled as a descriptive statistic rather than global P95. A missing point is a gap; partial aggregates visibly identified.
5. Sortable if time permits, compact service table: service/region, recent error rate, change in percentage points, median daily P95, cost/requests as space permits, and data-quality notes. Row selection may set the service filter.
6. Accessible data-quality details with each flagged issue and treatment.

Mobile: maintain this information order; stack KPI cards as needed, responsive charts, table scroll if necessary, visible filter. Use semantic labels, keyboard-operable controls, focus markers, contrast, text alongside status color, and appropriate units/tooltips. Handle loading, error/retry, empty filtered results and sparse data.

## 7. Architecture and API

**Stack:** Next.js App Router, TypeScript, Tailwind CSS, Recharts, Lucide React; Vitest as a dev dependency. Use native HTML controls and ordinary CSS utilities unless an accessible primitive saves time. shadcn/ui is optional, not required.

```text
app/
  api/usage/route.ts
  page.tsx
  layout.tsx
  globals.css
components/
  dashboard.tsx
  attention-panel.tsx
  metric-card.tsx
  usage-chart.tsx
  service-table.tsx
  quality-details.tsx
data/service-usage.json
lib/
  types.ts
  clean-data.ts
  analytics.ts
tests/
  clean-data.test.ts
  analytics.test.ts
PRD.md
README.md
```

Route: `GET /api/usage?service=search` (optional service; missing or `all` = all services). Invalid/unknown service returns 400 with a concise error. No nonessential network requests.

Proposed response:
```ts
{
  meta: {
    startDate: string,
    endDate: string,
    reportingDate: string,
    services: string[],
    selectedService: string | null,
    recentWindow: { start: string, end: string },
    previousWindow: { start: string, end: string }
  },
  records: CleanUsage[],
  summary: { recent: Summary, previous: Summary },
  daily: DailyPoint[],
  serviceBreakdown: ServiceSummary[],
  insights: Insight[],
  quality: { observed: number, expected: number, issues: QualityIssue[] }
}
```

JSON data goes through pure cleaning functions on the server and stays as a small local asset. Filter-specific aggregates are built from cleaned data using the same functions. Fetch once for initial view and on filter changes; prevent stale response updates. No need for Redux, React Query, DB, or custom state library. Snapshot size is tiny; favor clarity over caching complexity.

Use npm + lockfile for reproducibility. On a fresh clone, a single shell command starts local dev: `npm ci && npm run dev`. Provide `npm test`, `npm run build`, and `npm run start` independently; document minimum Node version and deployment instructions. Vercel preview optional.

## 8. Acceptance and verification

- [ ] Fresh clone startup succeeds; page and GET endpoint work without credentials.
- [ ] Default metrics agree with independent dataset calculations in section 5.
- [ ] Selecting any of eight unique services updates trend, metrics, table, insight and issue details; selecting all restores defaults.
- [ ] Every date appears along the trend timeline. Web-gateway Oct 19 is missing, not zero; latency nulls are gaps.
- [ ] Duplicates never inflate requests/cost; conflict and cost policy are visible.
- [ ] Automated insight derives from data, correctly identifies search, and displays comparison dates and evidence.
- [ ] Unit tests cover deduplication including conflict, normalization, a missing date, both null and negative metric values, and weighted error rate; use a dataset regression where practical.
- [ ] Production build and tests pass; check rendered page on desktop and mobile, filter, API response, console, and keyboard navigation.
- [ ] README records choices, tradeoffs, one-command start, test/build commands and known limits. No secrets/employer code; Git repository is public only when explicitly published.

## 9. Timebox

| Time | Milestone |
| --- | --- |
| 0–10 min | Confirm PRD, scaffold repo, preserve source fixture. |
| 10–25 min | Data cleaning, analytics, tests, endpoint. |
| 25–45 min | One-page dashboard, KPI cards, chart and filter. |
| 45–53 min | Insight and quality details; targeted UI refinements. |
| 53–60 min | Verify calculations, run tests/build, README, public push/submission. |

If behind schedule drop P2, then optional visual polish; never sacrifice the core experience for a stretch.

## 10. Selected Codex skills

Install only project-scoped skills from their upstream repositories after reviewing their contents. Skills are optional development guidance and must not be required to run the application.

| Skill | Purpose | Priority |
| --- | --- | --- |
| [frontend-design](https://www.skills.sh/anthropics/skills/frontend-design) | Distinctive, intentional dashboard layout. | Build |
| [vercel-react-best-practices](https://www.skills.sh/vercel-labs/agent-skills/vercel-react-best-practices) | Server/client boundaries and lean React state. | Build |
| [vitest](https://www.skills.sh/antfu/skills/vitest) | Focused TypeScript unit tests; use stable package versions. | Build |
| [web-design-guidelines](https://www.skills.sh/vercel-labs/agent-skills/web-design-guidelines) | Accessibility and UX review once UI works. | Review |
| [verification-before-completion](https://www.skills.sh/obra/superpowers/verification-before-completion) | Evidence-based checks before claiming done. | Review |
| [webapp-testing](https://www.skills.sh/anthropics/skills/webapp-testing) or [playwright](https://www.skills.sh/openai/skills/playwright) | Browser smoke checks; pick one, not both. | Optional |
| [shadcn](https://www.skills.sh/shadcn-ui/ui/shadcn) | Component guidance only if shadcn is selected. | Optional |

Suggested commands from the root of the repo, choosing Codex and project installation when prompted:

```bash
npx skills add https://github.com/anthropics/skills --skill frontend-design
npx skills add https://github.com/vercel-labs/agent-skills --skill vercel-react-best-practices
npx skills add https://github.com/antfu/skills --skill vitest
npx skills add https://github.com/vercel-labs/agent-skills --skill web-design-guidelines
npx skills add https://github.com/obra/superpowers --skill verification-before-completion
```

No need to install all skills at once. Review skill text/scripts and permissions before installation; keep the public repo free of unnecessary vendor files. Do not install an additional skill if it duplicates an existing one.

## 11. References

- Skills CLI: https://www.skills.sh/docs/cli
- Next.js Route Handlers: https://nextjs.org/docs/app/getting-started/route-handlers
- Next.js Vitest guide: https://nextjs.org/docs/app/guides/testing/vitest
- Recharts missing point examples: https://recharts.github.io/en-US/examples/LineChartConnectNulls/
- Optional shadcn chart component: https://ui.shadcn.com/docs/components/radix/chart

## 12. Open decisions

This document proposes a name, a seven-day comparison, duplicate precedence, cost exclusion for ambiguous negative values, and heuristic alert thresholds. They are implementation assumptions, not employer-provided rules. Review and revise if a better interpretation is available. No application implementation or skill installation has taken place at this PRD checkpoint.
