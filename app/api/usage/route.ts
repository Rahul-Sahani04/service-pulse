import rawUsage from "../../../data/service-usage.json";
import { cleanUsage, normalizeService } from "../../../lib/clean-data";
import { dateRangeError } from "../../../lib/dates";
import { buildUsageReport } from "../../../lib/usage-report";

const { range: datasetRange, ...usage } = cleanUsage(rawUsage);

export function GET(request: Request): Response {
  const params = new URL(request.url).searchParams;
  const values = params.getAll("service");
  const service = values.length ? normalizeService(values[0]) : "all";
  if (values.length > 1 || (service !== "all" && !usage.services.includes(service))) {
    return Response.json({ error: "Provide one known service name or use all." }, { status: 400 });
  }

  const from = params.getAll("from");
  const to = params.getAll("to");
  if (from.length > 1 || to.length > 1) {
    return Response.json({ error: "Provide each date bound at most once." }, { status: 400 });
  }
  if (!datasetRange) {
    return Response.json({ error: "Usage data is unavailable." }, { status: 500 });
  }

  const range = { start: from[0] ?? datasetRange.start, end: to[0] ?? datasetRange.end };
  const error = dateRangeError(range, datasetRange);
  if (error) return Response.json({ error }, { status: 400 });

  return Response.json(buildUsageReport({ ...usage, range: datasetRange }, service === "all" ? null : service, range));
}
