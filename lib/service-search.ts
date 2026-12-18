import type { ServiceSummary } from "./types";

export function filterServiceRows(rows: readonly ServiceSummary[], search: string): readonly ServiceSummary[] {
  const term = search.trim().toLowerCase();
  if (!term) return rows;

  return rows.filter(({ service, regions }) => service.toLowerCase().includes(term) ||
    regions.some((region) => region.toLowerCase().includes(term)),
  );
}
