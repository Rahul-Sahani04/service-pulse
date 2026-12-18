import { useState } from "react";
import type { FormEvent } from "react";
import { CalendarDays, ChevronDown } from "lucide-react";
import { countDays, dateRangeError, trailingDateRange } from "../lib/dates";
import type { DateRange } from "../lib/types";
import { formatRange } from "./format";

type Preset = "all" | "7" | "14" | "custom";

export function DateRangeFilter({ bounds, range, onChange }: {
  bounds: DateRange | undefined;
  range: DateRange | null;
  onChange: (range: DateRange | null) => void;
}) {
  const [preset, setPreset] = useState<Preset>("all");
  const [draft, setDraft] = useState<DateRange>({ start: "", end: "" });
  const [error, setError] = useState<string | null>(null);
  function selectPreset(value: Preset) {
    if (!bounds) return;
    setPreset(value);
    setError(null);
    if (value === "custom") {
      setDraft(range ?? bounds);
    } else {
      onChange(value === "all" ? null : trailingDateRange(bounds, Number(value)));
    }
  }

  function applyCustom(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!bounds) return;
    const validationError = dateRangeError(draft, bounds);
    setError(validationError);
    if (!validationError) onChange(draft);
  }

  return (
    <form className="date-filter" onSubmit={applyCustom} noValidate>
      <label className="filter-field">
        <span>Date range</span>
        <span className="select-shell">
          <CalendarDays size={16} className="select-leading" aria-hidden="true" />
          <select value={preset} onChange={(event) => selectPreset(event.target.value as Preset)} disabled={!bounds}>
            <option value="7">Last 7 days</option>
            <option value="14">Last 14 days</option>
            <option value="all">{bounds ? `All ${countDays(bounds)} days` : "Full snapshot"}</option>
            <option value="custom">Custom range</option>
          </select>
          <ChevronDown size={15} className="select-chevron" aria-hidden="true" />
        </span>
      </label>
      {preset === "custom" && bounds ? (
        <fieldset className="custom-range" aria-describedby="custom-range-help">
          <legend className="sr-only">Custom dates</legend>
          <div className="custom-range-fields">
            <label className="filter-field">
              <span>From</span>
              <input type="date" name="from" required min={bounds.start} max={bounds.end} value={draft.start}
                aria-invalid={error ? true : undefined} aria-describedby={error ? "custom-range-error" : undefined}
                onChange={(event) => { setDraft({ ...draft, start: event.target.value }); setError(null); }} />
            </label>
            <label className="filter-field">
              <span>To</span>
              <input type="date" name="to" required min={bounds.start} max={bounds.end} value={draft.end}
                aria-invalid={error ? true : undefined} aria-describedby={error ? "custom-range-error" : undefined}
                onChange={(event) => { setDraft({ ...draft, end: event.target.value }); setError(null); }} />
            </label>
            <button className="action" type="submit">Apply range</button>
          </div>
          <p id="custom-range-help">Available dates {formatRange(bounds, true)}</p>
          {error ? <p id="custom-range-error" role="alert">{error}</p> : null}
        </fieldset>
      ) : null}
    </form>
  );
}
