import { normalizeService } from "./clean-data";
import { isIsoDate } from "./dates";
import type { DateRange } from "./types";

export type DatePreset = "all" | "7" | "14" | "custom";

interface FilterChanges {
  service?: string;
  dates?: { preset: DatePreset; range: DateRange | null };
  tableSearch?: string;
}

const filtersChanged = "servicepulse:filters-changed";

export function readDashboardFilters(search: string) {
  const params = new URLSearchParams(search);
  const usage = new URLSearchParams();
  for (const name of ["service", "from", "to"]) {
    for (const value of params.getAll(name)) usage.append(name, value);
  }

  const from = usage.get("from");
  const to = usage.get("to");
  const range = isIsoDate(from) && isIsoDate(to) && from <= to ? { start: from, end: to } : null;
  const preset = params.get("preset");
  let datePreset: DatePreset = "all";
  if (from !== null || to !== null) {
    datePreset = range && (preset === "7" || preset === "14") ? preset : "custom";
  }

  return {
    usageQuery: usage.toString(),
    service: normalizeService(usage.get("service") ?? "all"),
    range,
    datePreset,
    tableSearch: params.get("q") ?? "",
  };
}

export function subscribeToDashboardUrl(listener: () => void) {
  window.addEventListener("popstate", listener);
  window.addEventListener(filtersChanged, listener);
  return () => {
    window.removeEventListener("popstate", listener);
    window.removeEventListener(filtersChanged, listener);
  };
}

export function getDashboardSearch() {
  return window.location.search;
}

export function writeDashboardFilters(changes: FilterChanges, replace = false) {
  const url = new URL(window.location.href);
  const { searchParams } = url;
  if (changes.service !== undefined) {
    if (changes.service === "all") searchParams.delete("service");
    else searchParams.set("service", changes.service);
  }
  if (changes.dates) {
    const { preset, range } = changes.dates;
    searchParams.delete("preset");
    if (range) {
      searchParams.set("from", range.start);
      searchParams.set("to", range.end);
      if (preset === "7" || preset === "14") searchParams.set("preset", preset);
    } else {
      searchParams.delete("from");
      searchParams.delete("to");
    }
  }
  if (changes.tableSearch !== undefined) {
    if (changes.tableSearch) searchParams.set("q", changes.tableSearch);
    else searchParams.delete("q");
  }

  if (url.href === window.location.href) return;
  if (replace) window.history.replaceState(null, "", url);
  else window.history.pushState(null, "", url);
  window.dispatchEvent(new Event(filtersChanged));
}
