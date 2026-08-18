/**
 * A review thread, derived from the run that produced it.
 *
 * WHAT THIS REPLACES. The Revenue review rendered four fixed blocks — landed,
 * what moved, who moved it, what it means — regardless of what the recipe
 * declared. The recipe declares six steps. So the plan overlay listed six beats,
 * the user could reorder them, and then the thread showed four cards in an order
 * nothing could change. Editing a skill file (which is now the point) changed the
 * plan and not the thread.
 *
 * Now one card per step, from the run's own steps. Two consequences worth
 * stating, because they are the reason to do it this way:
 *
 *   1. The thread cannot drift from the recipe. Add a step to revenue.yaml and a
 *      card appears; the ordering is the file's ordering.
 *   2. Every figure on a card comes from THAT card's step. The old blocks issued
 *      their own chart queries alongside the run, so a card could show a number
 *      the run had not produced — two sources for one claim, which is how they
 *      come to disagree.
 *
 * This module is pure: it shapes a run into view models and knows nothing about
 * React. Formatting comes from the semantic layer's own `formatValue`, so a card
 * spells a figure the way every other surface spells it.
 */
import { formatValue } from "./context/graph.ts";
import { desiredDirections, driversFor, goalFor, guardrailMetricsFor } from "./data.ts";
import type { SkillStep } from "./skill/run";
import type { Workflow } from "./types";

/** A figure with the comparison the step itself returned, if it returned one. */
export interface BeatFigure {
  value: string;
  /** What the figure is OF — the metric's display label. */
  label: string;
  /** The prior period as the same step reported it, or null when it reported one period. */
  priorValue: string | null;
  priorLabel: string | null;
  /** Signed change, derived only from two figures THIS step returned. */
  change: string | null;
  /** Which way it moved, for the reader. */
  changeDir: "up" | "down" | "flat" | null;
  /**
   * Whether that move is the direction the graph WANTS — the thing worth
   * colouring. Null when the graph declares no desired direction, in which case
   * the move gets no colour rather than a guessed one: `mrr` and `nrr` declare
   * none, and painting them green for "up" would be this app inventing the goal.
   */
  changeGood: boolean | null;
}

/** One row of a by-dimension answer, with its share of the step's own total. */
export interface BeatRow {
  label: string;
  value: string;
  /** Share of the rows' total, as a width. Absent when the total is zero or mixed-sign. */
  width: string | null;
  share: string | null;
}

export interface ReviewBeat {
  key: string;
  n: string;
  question: string;
  /** `surface` or `deepening`, as the recipe tiers it. */
  tier: string | null;
  /** The atom, spaced for display (`metric_decomposition` → `metric decomposition`). */
  atom: string;
  /** What the step was pointed at, for the card's footnote. */
  reads: string | null;

  /**
   * Four states, deliberately not three. `pending` is a step the service
   * declares unbuilt, which is different from `failed` (it broke) and different
   * from `empty` (it ran and the warehouse had nothing).
   */
  state: "ok" | "empty" | "pending" | "failed";
  /** Why, for every state but `ok`. */
  note: string | null;

  figure: BeatFigure | null;
  rows: BeatRow[] | null;
  /** The step's own sentence, when the atom wrote one. Usually null. */
  reading: string | null;
  /** Set when the step asked for a reading tier and the atom wrote nothing. */
  readingMissing: boolean;
}

/** Every metric this workflow declares, name → unit, for formatting. */
function unitsFor(wf: Workflow): Record<string, string | null> {
  const units: Record<string, string | null> = {};
  const goal = goalFor(wf);
  if (goal) units[goal.name] = goal.unit ?? null;
  for (const d of driversFor(wf)) units[d.id] = d.unit;
  for (const g of guardrailMetricsFor(wf)) units[g.id] = g.unit;
  return units;
}

/** A metric's display label, from the graph where it declares one. */
function labelFor(wf: Workflow, metric: string): string {
  const goal = goalFor(wf);
  if (goal?.name === metric) return goal.label;
  const driver = driversFor(wf).find((d) => d.id === metric);
  if (driver) return driver.label;
  const guardrail = guardrailMetricsFor(wf).find((g) => g.id === metric);
  if (guardrail) return guardrail.label;
  /* Not declared on this graph — spell the raw name rather than invent a label,
     since a wrong label on a real number is worse than an unpolished one. */
  return metric.replace(/_/g, " ");
}

/** Rows, as the atoms return them: a list of flat objects. */
function rowsOf(data: unknown): Record<string, unknown>[] {
  if (!Array.isArray(data)) return [];
  return data.filter(
    (r): r is Record<string, unknown> => !!r && typeof r === "object" && !Array.isArray(r),
  );
}

const numeric = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v) ? v : null;

/** A period's label from whichever time keys the atom happened to use. */
function periodLabel(row: Record<string, unknown>): string | null {
  const from = row.fromtime ?? row.period ?? row.time_period;
  if (typeof from !== "string") return null;
  /* `2025-06-01T00:00:00` and `2025-06-01` both reduce to the date. */
  return from.slice(0, 10);
}

/**
 * A single-metric answer over one or two periods.
 *
 * The change is computed here and ONLY from two values the same step returned.
 * That distinction matters: the `delta` atom returns `delta: null` for a
 * single-period window, and it would be easy to fill that in from the `summary`
 * step next door. Doing so would attribute to one step a number another produced,
 * which is exactly the class of quiet error this app is built to avoid.
 */
function figureOf(
  rows: Record<string, unknown>[],
  metric: string,
  unit: string | null,
  label: string,
  desired: string | null,
): BeatFigure | null {
  if (!rows.length) return null;
  const current = rows[rows.length - 1];
  const value = numeric(current[metric]);
  if (value === null) return null;

  /* An explicit delta from the atom beats a derived one — it knows its own
     window, and `pct_change` is its arithmetic, not ours. */
  const ownDelta = numeric(current.delta);
  const ownPct = numeric(current.pct_change);

  const prior = rows.length > 1 ? rows[rows.length - 2] : null;
  const priorValue = prior ? numeric(prior[metric]) : null;

  const diff = ownDelta ?? (priorValue !== null ? value - priorValue : null);
  const pct =
    ownPct ??
    (priorValue !== null && priorValue !== 0 ? (value - priorValue) / Math.abs(priorValue) : null);

  return {
    value: formatValue(value, unit),
    label,
    priorValue: priorValue !== null ? formatValue(priorValue, unit) : null,
    priorLabel: prior ? periodLabel(prior) : null,
    change:
      diff === null
        ? null
        : `${diff >= 0 ? "+" : "−"}${formatValue(Math.abs(diff), unit)}` +
          (pct !== null ? ` · ${diff >= 0 ? "+" : "−"}${Math.abs(pct * 100).toFixed(1)}%` : ""),
    changeDir: diff === null ? null : diff > 0 ? "up" : diff < 0 ? "down" : "flat",
    changeGood:
      diff === null || diff === 0 || !desired
        ? null
        : desired === "up"
          ? diff > 0
          : desired === "down"
            ? diff < 0
            : null,
  };
}

/** A by-dimension answer, ranked, with each row's share of the step's total. */
function rowsFor(
  rows: Record<string, unknown>[],
  metric: string,
  dimension: string,
  unit: string | null,
): BeatRow[] | null {
  const shaped = rows
    .map((r) => ({ label: String(r[dimension] ?? "—"), raw: numeric(r[metric]) }))
    .filter((r) => r.raw !== null) as { label: string; raw: number }[];
  if (!shaped.length) return null;

  shaped.sort((a, b) => Math.abs(b.raw) - Math.abs(a.raw));

  /* Shares only where they mean something. A set of mixed-sign contributions
     (some segments up, some down) has no honest denominator — "40% of the total"
     when the total is a near-zero net is a number that misleads. */
  const allSameSign = shaped.every((r) => r.raw >= 0) || shaped.every((r) => r.raw <= 0);
  const total = shaped.reduce((sum, r) => sum + Math.abs(r.raw), 0);
  const shareable = allSameSign && total > 0;
  const biggest = Math.abs(shaped[0].raw);

  return shaped.map((r) => ({
    label: r.label,
    value: formatValue(r.raw, unit),
    /* Bar width is against the LARGEST row, not the total: it is a comparison
       between rows, and against a total every bar in a long tail is invisible. */
    width: biggest > 0 ? `${Math.max(2, Math.round((Math.abs(r.raw) / biggest) * 100))}%` : null,
    share: shareable ? `${((Math.abs(r.raw) / total) * 100).toFixed(1)}%` : null,
  }));
}

/**
 * Put the run's steps in the order the plan was left in.
 *
 * A skill runs its steps in file order and the service returns them that way, so
 * the plan overlay's ↑ / ↓ used to be theatre: you reordered the beats, confirmed,
 * and the thread came back in the file's order regardless. The plan IS the build
 * order — that is the whole claim the overlay makes — so the order it was
 * confirmed in is what the cards are read in.
 *
 * Applied to the RENDER, not the run: the steps are independent queries whose
 * results do not depend on the sequence they were computed in, so reordering
 * cards is faithful rather than a re-run. Matching is on the question text, which
 * is what both sides were made from (`adaptPlanBeats` maps `step.question -> q`).
 *
 * A step the plan does not name keeps its run position at the end rather than
 * being dropped — the run is what happened, and hiding a step the service
 * computed would be the screen editing the record.
 */
function inPlanOrder(steps: SkillStep[], order?: string[]): SkillStep[] {
  if (!order?.length) return steps;

  const rank = new Map(order.map((q, i) => [q, i]));
  const ranked = steps.filter((s) => rank.has(s.question ?? ""));
  const rest = steps.filter((s) => !rank.has(s.question ?? ""));

  ranked.sort((a, b) => (rank.get(a.question ?? "") ?? 0) - (rank.get(b.question ?? "") ?? 0));
  return [...ranked, ...rest];
}

/**
 * The run, as the cards of a thread.
 *
 * Order is the plan's order when a plan built this thread, and the recipe's order
 * otherwise. Nothing here decides what a thread CONTAINS — that decision lives in
 * the skill file.
 */
export function deriveReviewBeats(
  steps: SkillStep[],
  wf: Workflow = "revenue",
  order?: string[],
): ReviewBeat[] {
  const units = unitsFor(wf);
  const directions = desiredDirections(wf);

  return inPlanOrder(steps, order).map((step, i) => {
    const rows = rowsOf(step.data);
    const metric = step.metric_name ?? null;
    const dimension = step.dimension ?? null;
    const unit = metric ? (units[metric] ?? null) : null;
    const label = metric ? labelFor(wf, metric) : "";

    const base = {
      key: `${step.step ?? i + 1}:${step.atom}`,
      /* Numbered by POSITION, like the plan's beats are — a reordered thread
         reading 3, 1, 2 would be showing the file's numbering for an order the
         file does not have. The service's own step number stays in `key`. */
      n: String(i + 1),
      question: step.question ?? `Step ${i + 1}`,
      tier: step.tier ?? null,
      atom: step.atom.replace(/_/g, " "),
      reads: metric ? (dimension ? `${label} by ${dimension}` : label) : null,
      reading: step.readingText,
      readingMissing: false,
    };

    if (step.status === "not_implemented") {
      return {
        ...base,
        state: "pending" as const,
        note: step.reason ?? "not built yet",
        figure: null,
        rows: null,
      };
    }

    if (step.status !== "ok") {
      /* `unavailable` and `error` are both failures of this step, but their
         reasons say very different things — a target the graph does not declare
         versus a query that broke — so the reason is shown, never a generic. */
      return {
        ...base,
        state: "failed" as const,
        note: step.reason ?? `the step returned ${step.status}`,
        figure: null,
        rows: null,
      };
    }

    const figure =
      metric && !dimension
        ? figureOf(rows, metric, unit, label, metric ? (directions[metric] ?? null) : null)
        : null;
    const byDimension = metric && dimension ? rowsFor(rows, metric, dimension, unit) : null;

    if (!figure && !byDimension) {
      return {
        ...base,
        state: "empty" as const,
        note: rows.length
          ? `the step answered, but nothing in its rows reads as ${metric ?? "a figure"}`
          : "the step ran and the warehouse recorded nothing for this window",
        figure: null,
        rows: null,
      };
    }

    return {
      ...base,
      state: "ok" as const,
      note: null,
      figure,
      rows: byDimension,
      /* The recipe asked for a sentence and the atom wrote none. Said on the card
         rather than only in the footer, because the card is where the reader is
         looking for the conclusion. */
      readingMissing: !!step.reading && !step.readingText,
    };
  });
}
