import type { DateRange } from "./types";

const dayMs = 86_400_000;

export function isIsoDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.length !== 10) {
    return false;
  }
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value;
}

export function shiftDate(date: string, days: number): string {
  return new Date(Date.parse(date) + days * dayMs).toISOString().split("T")[0];
}

export function dateInRange(date: string, { start, end }: DateRange): boolean {
  return date >= start && date <= end;
}

export function dateRangeError({ start, end }: DateRange, bounds: DateRange): string | null {
  if (!isIsoDate(start) || !isIsoDate(end)) return "Use valid dates in YYYY-MM-DD format.";
  if (start > end) return "The start date must be on or before the end date.";
  if (!dateInRange(start, bounds) || !dateInRange(end, bounds)) {
    return `Dates must be within the dataset range (${bounds.start} through ${bounds.end}).`;
  }
  return null;
}

export function trailingDateRange({ start, end }: DateRange, days: number): DateRange {
  return { start: countDays({ start, end }) <= days ? start : shiftDate(end, 1 - days), end };
}

export function countDays({ start, end }: DateRange): number {
  return (Date.parse(end) - Date.parse(start)) / dayMs + 1;
}

export function datesInRange(range: DateRange): string[] {
  return Array.from({ length: countDays(range) }, (_, offset) => shiftDate(range.start, offset));
}
