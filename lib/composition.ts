
import { SEGMENT_MARK } from "./tokens.ts";
import type { AtomResult } from "./skill/atoms";
import type { ComposedGuardrail } from "./context/compose";

export interface SplitPart {
  label: string;
  width: string;
  fill: string;
  share: number;
}

export interface MoverSplit {
  metric: string;
  label: string;
  lead: string | null;
  parts: SplitPart[];
  sub: string;
  note: string | null;
}


function fillFor(index: number): string {
  return SEGMENT_MARK[index % SEGMENT_MARK.length];
}

const numeric = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v) ? v : null;


export function splitOf(
  driver: ComposedGuardrail,
  dimension: string,
  result: AtomResult,
): MoverSplit {
  const base: MoverSplit = {
    metric: driver.id,
    label: driver.label,
    lead: null,
    parts: [],
    sub: "",
    note: null,
  };

  if (result.error) {
    return { ...base, note: result.error };
  }
  if (result.pending) {
    return { ...base, note: "the contributor atom is catalogued but not computable yet" };
  }

  const rows = Array.isArray(result.data)
    ? (result.data.filter(
        (r) => !!r && typeof r === "object" && !Array.isArray(r),
      ) as Record<string, unknown>[])
    : [];

  const members = rows
    .map((r) => ({ label: String(r[dimension] ?? "—"), raw: numeric(r[driver.id]) }))
    .filter((m) => m.raw !== null) as { label: string; raw: number }[];

  if (!members.length) {
    return {
      ...base,
      note: rows.length
        ? `the answer carried no ${driver.id} figure per ${dimension}`
        : `nothing was recorded for ${driver.label} by ${dimension} in this window`,
    };
  }

  const mixedSign = !(members.every((m) => m.raw >= 0) || members.every((m) => m.raw <= 0));
  const total = members.reduce((sum, m) => sum + Math.abs(m.raw), 0);

  if (mixedSign || total === 0) {
    return {
      ...base,
      note: mixedSign
        ? `these ${dimension} members move in both directions, so no share of ${driver.label} is shown`
        : `${driver.label} is zero across every ${dimension}, so there is nothing to split`,
    };
  }

  members.sort((a, b) => Math.abs(b.raw) - Math.abs(a.raw));

  const parts = members.map((m, i) => {
    const share = Math.abs(m.raw) / total;
    return {
      label: m.label,
      share,
      width: `${(share * 100).toFixed(1)}%`,
      fill: fillFor(i),
    };
  });


  const leads = parts[0].share >= 0.5 && (parts.length === 1 || parts[0].share >= parts[1].share * 1.5);

  return {
    metric: driver.id,
    label: driver.label,
    lead: leads ? `${parts[0].label} ${(parts[0].share * 100).toFixed(0)}%` : null,
    parts,
    sub: parts.map((p) => `${p.label} ${(p.share * 100).toFixed(0)}%`).join(" · "),
    note: null,
  };
}
