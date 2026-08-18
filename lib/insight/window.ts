import { GRAIN_DAYS } from "./kinds";
import type { TimeGrain } from "./kinds";

/**
 * The window a chart should read: `timeRange` days back from `anchor`.
 *
 * WHY THIS OVERRIDES THE SDK. da-insight-sdk computes its own window with
 * `getDateRange(timeRange, timeGrain)`, which counts back from TODAY. For a live
 * warehouse that is right. For a context graph it is not, and visibly so: a graph
 * is composed for a declared window, so a series counted back from today ended
 * fourteen months after the figure printed beside it and the two disagreed on
 * screen. Anchoring to the graph's `totime` puts the last point of the series on
 * the same period as the stored figure.
 *
 * Falls back to today when a workflow declares no window — the only case where
 * the SDK's own behaviour is the one we want.
 */
export function windowEndingAt(
  grain: TimeGrain,
  timeRange: number,
  anchor: string | null,
): { fromtime: string; totime: string } {
  const periods = Math.max(1, Math.round(timeRange / GRAIN_DAYS[grain]));
  /* Parsed with an explicit Z: `new Date("2025-06-01T00:00:00")` is LOCAL time,
     and west of UTC `toISOString()` then reports the previous day. */
  const end = anchor ? new Date(`${anchor}T00:00:00Z`) : new Date();
  const safeEnd = Number.isNaN(end.getTime()) ? new Date() : end;
  const start = new Date(safeEnd.getTime() - periods * GRAIN_DAYS[grain] * 86_400_000);
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  return { fromtime: iso(start), totime: iso(safeEnd) };
}
