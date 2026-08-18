/**
 * One mover's split across a dimension — the shaping half of the surface's
 * `composition-split` slot, kept out of the component so it can be tested and
 * read on its own.
 *
 * The old `SegComposition` type this replaces had three fixed fields — `smb`,
 * `mid`, `ent` — which is one workspace's segment members written into a type. A
 * split has as many parts as the dimension has members, and which members those
 * are is the graph's to say.
 */
import { SEGMENT_MARK } from "./tokens.ts";
import type { AtomResult } from "./skill/atoms";
import type { ComposedGuardrail } from "./context/compose";

export interface SplitPart {
  label: string;
  /** Share of the mover, as a width. */
  width: string;
  fill: string;
  share: number;
}

export interface MoverSplit {
  metric: string;
  label: string;
  /** The dominant member, when one clearly leads. Null when none does. */
  lead: string | null;
  parts: SplitPart[];
  /** `SMB 2% · Mid 5% · Ent 94%`, for reading the bar without hovering it. */
  sub: string;
  /** Why there are no parts — an outage, a gap, or a genuinely empty answer. */
  note: string | null;
}

/**
 * A fill per member, cycling when a dimension has more members than the palette.
 *
 * Cycling repeats a colour rather than inventing one: the tokens are a designed
 * set of three, and a generated fourth would sit outside the theme in both light
 * and dark. Repetition is legible because the parts are labelled underneath.
 */
function fillFor(index: number): string {
  return SEGMENT_MARK[index % SEGMENT_MARK.length];
}

const numeric = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v) ? v : null;

/**
 * Shape one contributor answer into a split.
 *
 * Shares are of the ABSOLUTE contributions. A mover is a signed quantity —
 * churned_mrr is negative throughout — and "94% of churn came from Enterprise" is
 * about magnitude, not sign. Where the members disagree in sign, there is no
 * honest denominator at all and the split is withheld with its reason, the same
 * rule the review beats follow.
 */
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

  /* "Leads" means a real margin, not merely first. A 34/33/33 split has no
     leader, and calling the first row one would invent a finding — the surprise
     the skill looks for is concentration, and concentration needs a gap. */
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
