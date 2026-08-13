/**
 * The reporting period, and the thresholds that turn a number into a severity.
 *
 * PERIOD IS PINNED, deliberately. Two facts about the current dataset make
 * "latest month" the wrong default:
 *   - occurred_at runs to 2026-09-30, ahead of the wall clock, so the newest
 *     month is a period that has not happened yet.
 *   - 2026-09 carries a churn spike of about -94k across 84 rows, roughly 20x
 *     any other month, which reads as generation artefact rather than signal.
 * August 2026 is the month containing today's date and is fully populated, so
 * it is the current period and July is the comparison. Unpin this once the
 * dataset is regenerated.
 */
export const CURRENT_MONTH = "2026-08-01";
export const PRIOR_MONTH = "2026-07-01";

/**
 * Activation runs on a weekly cadence (Functional altitude), so it needs its own
 * period. Today is a Wednesday, which makes the current week incomplete; the
 * last complete Monday-week is the reporting week.
 */
export const ACTIVATION_WEEK = "2026-08-03";
export const PRIOR_WEEK = "2026-07-27";

/** Wording that follows from the period, so no screen hardcodes a month name. */
export const PERIOD_LABEL = "August";
export const PRIOR_LABEL = "July";

/**
 * Severity thresholds.
 *
 * These belong in the warehouse — a status dot IS a comparison against a
 * target, and inventing the target in the app means the colour is an opinion
 * rather than a measurement. There is no target table in b2b_new yet (searched
 * every column for target/budget/benchmark/threshold/goal/forecast/quota; the
 * only hits are dim_campaign's targeting attributes), so the thresholds live
 * here, in one place, explicitly. Replace this with fact_metric_target when it
 * exists and delete the constant, not the concept.
 */
export interface Threshold {
  /** Comparison direction: is a bigger number better? */
  higherIsBetter: boolean;
  /** Below (or above, when lower is better) this, the metric is watchful. */
  watchful: number;
  /** Past this, it is critical. */
  critical: number;
}

export const THRESHOLDS: Record<string, Threshold> = {
  netNewMrr: { higherIsBetter: true, watchful: 0, critical: -1 },
  nrr: { higherIsBetter: true, watchful: 100, critical: 95 },
  grr: { higherIsBetter: true, watchful: 90, critical: 85 },
  churnRate: { higherIsBetter: false, watchful: 1, critical: 2 },
  activationRate: { higherIsBetter: true, watchful: 26, critical: 20 },
  healthScore: { higherIsBetter: true, watchful: 60, critical: 40 },
};

export type Severity = "nominal" | "watchful" | "critical";

export function severityFor(metric: keyof typeof THRESHOLDS | string, value: number): Severity {
  const t = THRESHOLDS[metric];
  if (!t) return "nominal";
  if (t.higherIsBetter) {
    if (value < t.critical) return "critical";
    if (value < t.watchful) return "watchful";
    return "nominal";
  }
  if (value > t.critical) return "critical";
  if (value > t.watchful) return "watchful";
  return "nominal";
}
