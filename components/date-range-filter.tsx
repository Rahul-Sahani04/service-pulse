import { useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { CalendarDays, ChevronDown } from "lucide-react";
import type { DatePreset } from "../lib/dashboard-filters";
import { countDays, dateRangeError, trailingDateRange } from "../lib/dates";
import type { DateRange } from "../lib/types";
import { formatRange } from "./format";

export function DateRangeFilter({ bounds, range, appliedPreset, onChange, children }: {
  bounds: DateRange | undefined;
  range: DateRange | undefined;
  appliedPreset: DatePreset;
  onChange: (preset: DatePreset, range: DateRange | null) => void;
  children?: ReactNode;
}) {
  const selection = `${appliedPreset}:${range?.start ?? ""}:${range?.end ?? ""}`;
  const [editor, setEditor] = useState<{ selection: string; draft: DateRange; error: string | null }>();
  const activeEditor = editor?.selection === selection ? editor : undefined;
  if (editor && !activeEditor) setEditor(undefined);
  const preset = activeEditor ? "custom" : appliedPreset;
  const draft = activeEditor?.draft ?? range ?? bounds;
  const error = activeEditor?.error;

  function selectPreset(value: DatePreset) {
    if (!bounds) return;
    if (value === "custom") {
      setEditor({ selection, draft: range ?? bounds, error: null });
    } else {
      setEditor(undefined);
      onChange(value, value === "all" ? null : trailingDateRange(bounds, Number(value)));
    }
  }

  function applyCustom(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!bounds || !draft || preset !== "custom") return;
    const validationError = dateRangeError(draft, bounds);
    if (validationError) {
      setEditor({ selection, draft, error: validationError });
    } else {
      setEditor(undefined);
      onChange("custom", draft);
    }
  }

  return (
    <form className="dashboard-filters" aria-label="Dashboard filters" onSubmit={applyCustom} noValidate>
      {children}
      <label className="filter-field">
        <span>Date range</span>
        <span className="select-shell">
          <CalendarDays size={16} className="select-leading" aria-hidden="true" />
          <select value={preset} onChange={(event) => selectPreset(event.target.value as DatePreset)} disabled={!bounds}>
            <option value="7">Last 7 days</option>
            <option value="14">Last 14 days</option>
            <option value="all">{bounds ? `All ${countDays(bounds)} days` : "Full snapshot"}</option>
            <option value="custom">Custom range</option>
          </select>
          <ChevronDown size={15} className="select-chevron" aria-hidden="true" />
        </span>
      </label>
      {preset === "custom" && bounds && draft ? (
        <fieldset className="custom-range" aria-describedby="custom-range-help">
          <legend className="sr-only">Custom dates</legend>
          <div className="custom-range-fields">
            <label className="filter-field">
              <span>From</span>
              <input type="date" name="from" required min={bounds.start} max={bounds.end} value={draft.start}
                aria-invalid={error ? true : undefined} aria-describedby={error ? "custom-range-error" : undefined}
                onChange={(event) => setEditor({ selection, draft: { ...draft, start: event.target.value }, error: null })} />
            </label>
            <label className="filter-field">
              <span>To</span>
              <input type="date" name="to" required min={bounds.start} max={bounds.end} value={draft.end}
                aria-invalid={error ? true : undefined} aria-describedby={error ? "custom-range-error" : undefined}
                onChange={(event) => setEditor({ selection, draft: { ...draft, end: event.target.value }, error: null })} />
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
