export interface CleanUsage {
  date: string;
  service: string;
  region: string;
  requests: number;
  errors: number;
  p95_ms: number | null;
  cost_usd: number | null;
}

export interface DateRange {
  start: string;
  end: string;
}

export interface UsageRange extends DateRange {
  // Supply the expected services if they might be absent from the input rows.
  services?: readonly string[];
}

export interface ComparisonRange {
  recent: DateRange;
  previous: DateRange | null;
}

export interface Coverage {
  observed: number;
  expected: number;
}

export interface QualityIssue {
  date: string | null;
  service: string | null;
  region: string | null;
  code:
    | "invalid_row"
    | "exact_duplicate"
    | "conflicting_duplicate"
    | "missing_service_day"
    | "missing_latency"
    | "invalid_latency"
    | "negative_cost"
    | "invalid_cost";
  explanation: string;
  originalValues?: unknown;
}

export interface CleanResult {
  rows: CleanUsage[];
  range: DateRange | null;
  services: string[];
  issues: QualityIssue[];
}

export interface Summary {
  requests: number | null;
  errors: number | null;
  errorRatePct: number | null;
  costUsd: number | null;
  medianDailyP95Ms: number | null;
  coverage: Coverage;
  costCoverage: { recorded: number; excluded: number };
  latencyObservations: number;
}

export interface PeriodComparison {
  recent: Summary;
  previous: Summary;
  changes: {
    requestsPct: number | null;
    errorRatePp: number | null;
    costPct: number | null;
    medianDailyP95Ms: number | null;
    medianDailyP95Pct: number | null;
  };
  coverageComplete: boolean;
  costCoverageComplete: boolean;
}

export interface DailyPoint {
  date: string;
  requests: number | null;
  errors: number | null;
  errorRatePct: number | null;
  costUsd: number | null;
  p95Ms: number | null;
  coverage: Coverage;
  costCoverage: Summary["costCoverage"];
}

export interface ServiceSummary extends PeriodComparison {
  service: string;
  regions: string[];
}

export interface Insight {
  service: string;
  comparison: PeriodComparison;
  recentFailures: { service: number; allServices: number; sharePct: number | null };
  triggers: ("error_rate" | "latency")[];
  evidence: string;
  recommendation: string;
}

export interface UsageResponse {
  meta: {
    startDate: string;
    endDate: string;
    datasetRange: DateRange;
    reportingDate: string;
    services: string[];
    selectedService: string | null;
    recentWindow: DateRange;
    previousWindow: DateRange | null;
  };
  records: CleanUsage[];
  summary: PeriodComparison;
  daily: DailyPoint[];
  serviceBreakdown: ServiceSummary[];
  insights: Insight[];
  insightMessage: string | null;
  quality: Coverage & {
    coveragePct: number | null;
    costCoverage: Summary["costCoverage"];
    issues: QualityIssue[];
  };
}
