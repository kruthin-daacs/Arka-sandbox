import { GRAIN_DAYS } from "./kinds";
import type { TimeGrain } from "./kinds";


export function windowEndingAt(
  grain: TimeGrain,
  timeRange: number,
  anchor: string | null,
): { fromtime: string; totime: string } {
  const periods = Math.max(1, Math.round(timeRange / GRAIN_DAYS[grain]));

  const end = anchor ? new Date(`${anchor}T00:00:00Z`) : new Date();
  const safeEnd = Number.isNaN(end.getTime()) ? new Date() : end;
  const start = new Date(safeEnd.getTime() - periods * GRAIN_DAYS[grain] * 86_400_000);
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  return { fromtime: iso(start), totime: iso(safeEnd) };
}
