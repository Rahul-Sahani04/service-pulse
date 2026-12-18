import { buildTrend, canAssessDeterioration, comparePeriods, comparisonWindows, detectInsights, summarizeServices, summarizeUsage } from "./analytics";
import { dateInRange } from "./dates";
import type { CleanResult, DateRange, UsageResponse } from "./types";

export function buildUsageReport(
  data: CleanResult & { range: DateRange }, selectedService: string | null, selection: DateRange = data.range,
): UsageResponse {
  const { start, end } = selection;
  const fullSnapshot = start === data.range.start && end === data.range.end;
  const windows = comparisonWindows(selection);
  const services = selectedService === null ? data.services : [selectedService];
  const rangeRecords = data.rows.filter((row) => dateInRange(row.date, selection));
  const records = selectedService === null ? rangeRecords : rangeRecords.filter((row) => row.service === selectedService);
  const range = { start, end, services };
  const { coverage, costCoverage } = summarizeUsage(records, range);
  const insights = detectInsights(rangeRecords, windows).filter((insight) =>
    selectedService === null || insight.service === selectedService,
  );
  const serviceBreakdown = summarizeServices(records, windows, services);
  // A service can remain in scope on a day with no records. Retain its known region for identification.
  for (const row of serviceBreakdown) {
    if (!row.regions.length) {
      row.regions = [...new Set(data.rows.filter(({ service }) => service === row.service).map(({ region }) => region))].sort();
    }
  }

  let insightMessage = null;
  if (!windows.previous) {
    insightMessage = "Deterioration comparison unavailable. The selected range has no equally long preceding period.";
  } else if (!insights.length) {
    insightMessage = serviceBreakdown.some(canAssessDeterioration)
      ? "No service met the configured deterioration thresholds for this selection."
      : "Deterioration comparison unavailable. There are too few comparable measurements.";
  }

  return {
    meta: {
      startDate: start, endDate: end, datasetRange: data.range, reportingDate: data.range.end, services: data.services, selectedService,
      recentWindow: windows.recent, previousWindow: windows.previous,
    },
    records,
    summary: comparePeriods(records, windows, services),
    daily: buildTrend(records, range),
    serviceBreakdown,
    insights,
    insightMessage,
    quality: {
      ...coverage,
      coveragePct: coverage.expected ? 100 * coverage.observed / coverage.expected : null,
      costCoverage,
      issues: data.issues.filter((issue) => (selectedService === null || issue.service === selectedService) &&
        (fullSnapshot || (issue.date !== null && dateInRange(issue.date, selection)))),
    },
  };
}
