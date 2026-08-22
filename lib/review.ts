
import { formatValue } from "./context/graph.ts";
import { desiredDirections, driversFor, goalFor, guardrailMetricsFor } from "./data.ts";
import type { SkillStep } from "./skill/run";
import type { Workflow } from "./types";

export interface BeatFigure {
  value: string;
  label: string;

  priorValue: string | null;
  priorLabel: string | null;
  change: string | null;
  changeDir: "up" | "down" | "flat" | null;

  changeGood: boolean | null;
}

export interface BeatRow {
  label: string;
  value: string;

  width: string | null;
  share: string | null;
}

export interface ReviewBeat {
  key: string;
  n: string;
  question: string;
  tier: string | null;
  atom: string;
  reads: string | null;


  state: "ok" | "empty" | "pending" | "failed";
  note: string | null;

  figure: BeatFigure | null;
  rows: BeatRow[] | null;
  reading: string | null;
  readingMissing: boolean;
}

function unitsFor(wf: Workflow): Record<string, string | null> {
  const units: Record<string, string | null> = {};
  const goal = goalFor(wf);
  if (goal) units[goal.name] = goal.unit ?? null;
  for (const d of driversFor(wf)) units[d.id] = d.unit;
  for (const g of guardrailMetricsFor(wf)) units[g.id] = g.unit;
  return units;
}

function labelFor(wf: Workflow, metric: string): string {
  const goal = goalFor(wf);
  if (goal?.name === metric) return goal.label;
  const driver = driversFor(wf).find((d) => d.id === metric);
  if (driver) return driver.label;
  const guardrail = guardrailMetricsFor(wf).find((g) => g.id === metric);
  if (guardrail) return guardrail.label;

  return metric.replace(/_/g, " ");
}

function rowsOf(data: unknown): Record<string, unknown>[] {
  if (!Array.isArray(data)) return [];
  return data.filter(
    (r): r is Record<string, unknown> => !!r && typeof r === "object" && !Array.isArray(r),
  );
}

const numeric = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v) ? v : null;

function periodLabel(row: Record<string, unknown>): string | null {
  const from = row.fromtime ?? row.period ?? row.time_period;
  if (typeof from !== "string") return null;
  return from.slice(0, 10);
}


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


  const allSameSign = shaped.every((r) => r.raw >= 0) || shaped.every((r) => r.raw <= 0);
  const total = shaped.reduce((sum, r) => sum + Math.abs(r.raw), 0);
  const shareable = allSameSign && total > 0;
  const biggest = Math.abs(shaped[0].raw);

  return shaped.map((r) => ({
    label: r.label,
    value: formatValue(r.raw, unit),

    width: biggest > 0 ? `${Math.max(2, Math.round((Math.abs(r.raw) / biggest) * 100))}%` : null,
    share: shareable ? `${((Math.abs(r.raw) / total) * 100).toFixed(1)}%` : null,
  }));
}


function inPlanOrder(steps: SkillStep[], order?: string[]): SkillStep[] {
  if (!order?.length) return steps;

  const rank = new Map(order.map((q, i) => [q, i]));
  const ranked = steps.filter((s) => rank.has(s.question ?? ""));
  const rest = steps.filter((s) => !rank.has(s.question ?? ""));

  ranked.sort((a, b) => (rank.get(a.question ?? "") ?? 0) - (rank.get(b.question ?? "") ?? 0));
  return [...ranked, ...rest];
}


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

      readingMissing: !!step.reading && !step.readingText,
    };
  });
}
