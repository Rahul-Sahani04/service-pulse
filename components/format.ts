import type { DateRange } from "../lib/types";

const integer = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const decimal = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
const currency = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });
const shortDate = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const fullDate = new Intl.DateTimeFormat("en-US", {
  month: "short", day: "numeric", year: "numeric", timeZone: "UTC",
});

export const unavailable = "Unavailable";
export const count = (value: number | null) => value === null ? unavailable : integer.format(value);
export const usd = (value: number | null) => value === null ? unavailable : currency.format(value);
export const percent = (value: number | null, digits = 2) => value === null ? unavailable : `${value.toFixed(digits)}%`;
export const milliseconds = (value: number | null) => value === null ? unavailable : `${decimal.format(value)} ms`;
export const compactNumber = (value: number) => compact.format(value);
export const formatDay = (date: string, withYear = false) => (withYear ? fullDate : shortDate).format(new Date(date));

export function formatRange({ start, end }: DateRange, withYear = false): string {
  if (start === end) return formatDay(start, withYear);
  if (start.slice(0, 7) === end.slice(0, 7)) {
    return `${formatDay(start)}–${Number(end.slice(8))}${withYear ? `, ${end.slice(0, 4)}` : ""}`;
  }
  return `${formatDay(start, withYear && start.slice(0, 4) !== end.slice(0, 4))} – ${formatDay(end, withYear)}`;
}

export function signed(value: number, unit: string): string {
  const sign = value > 0 ? "+" : value < 0 ? "−" : "";
  return `${sign}${Math.abs(value).toFixed(2)}${unit}`;
}
