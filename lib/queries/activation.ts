/**
 * The Activation workflow's datasets.
 *
 * NOT INCLUDED: funnel / reviewFunnel. The design draws a cohort funnel by
 * motion, and onboarding steps exist (fact_usage_event.onboarding_step_name),
 * but they do not gate the outcome in this dataset: 30% of Sales-led users who
 * reached their value moment have no onboarding-step event at all, and for the
 * 2026-08-03 cohort "Value moment" (11 users) exceeds every step before it
 * (kickoff 3, workspace setup 2, migration 7). A funnel built from that renders
 * bars that widen as they descend, which is worse than the demo values it would
 * replace. Those two keys stay illustrative until the steps are generated as a
 * gate on the value moment. Everything below is measured.
 */
import { count, growth, pct, pp } from "../format.ts";
import { ACTIVATION_WEEK, PRIOR_WEEK, severityFor } from "./period.ts";
import type { Dataset } from "./revenue.ts";

const n = (v: unknown) => Number(v ?? 0);

/** Signups and value-moment reach for the two reporting weeks, by motion. */
const COHORT_SQL = `
SELECT toString(toMonday(signup_at)) AS wk,
       motion,
       toUInt32(count()) AS signups,
       toUInt32(countIf(value_moment_at IS NOT NULL)) AS reached,
       toFloat64(avgIf(dateDiff('hour', signup_at, value_moment_at) / 24.0,
                       value_moment_at IS NOT NULL)) AS ttv_days
FROM dim_user
WHERE toMonday(signup_at) IN (toDate('${ACTIVATION_WEEK}'), toDate('${PRIOR_WEEK}'))
GROUP BY wk, motion`;

/** Blended rate for a week out of the per-motion rows. */
function weekRate(rows: Record<string, string | number | null>[], wk: string) {
  const mine = rows.filter((r) => r.wk === wk);
  const signups = mine.reduce((s, r) => s + n(r.signups), 0);
  const reached = mine.reduce((s, r) => s + n(r.reached), 0);
  const ttvWeighted = mine.reduce((s, r) => s + n(r.ttv_days) * n(r.reached), 0);
  return {
    signups,
    reached,
    rate: signups ? (reached / signups) * 100 : 0,
    ttv: reached ? ttvWeighted / reached : 0,
  };
}

export const ACTIVATION_DATASETS: Dataset[] = [
  /* Guardrails. The design's first chip is "vs target", but no target exists in
     the warehouse, so this compares against the trailing 8-week mean and says
     so — a comparison the data can actually support. It becomes "vs target" the
     day fact_metric_target lands. */
  {
    file: "activation.json",
    key: "guardrails",
    sql: `
SELECT toFloat64(sumIf(reached, wk = toDate('${ACTIVATION_WEEK}')) /
                 sumIf(signups, wk = toDate('${ACTIVATION_WEEK}')) * 100) AS cur_rate,
       toFloat64(sum(reached) / sum(signups) * 100) AS trailing_rate,
       toUInt32(sumIf(signups, wk = toDate('${ACTIVATION_WEEK}'))) AS cur_signups,
       toUInt32(sumIf(reached, wk = toDate('${ACTIVATION_WEEK}'))) AS cur_reached
FROM (
  SELECT toMonday(signup_at) AS wk, count() AS signups,
         countIf(value_moment_at IS NOT NULL) AS reached
  FROM dim_user
  WHERE toMonday(signup_at) <= toDate('${ACTIVATION_WEEK}')
    AND toMonday(signup_at) > subtractWeeks(toDate('${ACTIVATION_WEEK}'), 8)
  GROUP BY wk
)`,
    map: (rows) => {
      const r = rows[0];
      const cur = n(r.cur_rate);
      const trailing = n(r.trailing_rate);
      return [
        {
          label: "vs 8-wk avg",
          val: pp(cur - trailing),
          sev: severityFor("activationRate", cur),
        },
        {
          label: "this week",
          val: `${count(n(r.cur_signups))} → ${count(n(r.cur_reached))}`,
          sev: "nominal",
          neutral: true,
        },
      ];
    },
  },

  /* Accounts that signed up and have not reached value, oldest wait first —
     the honest version of "stuck", since the step a user is stuck AT cannot be
     established from this data. */
  {
    file: "activation.json",
    key: "worklist",
    sql: `
SELECT a.account_id AS id, a.account_name AS name, a.motion AS motion,
       toUInt32(count()) AS waiting,
       toUInt32(max(dateDiff('day', u.signup_at, addWeeks(toDate('${ACTIVATION_WEEK}'), 1)))) AS days
FROM dim_user AS u
INNER JOIN dim_account AS a ON a.account_id = u.account_id
WHERE u.value_moment_at IS NULL
  AND u.signup_at < addWeeks(toDate('${ACTIVATION_WEEK}'), 1)
  AND u.signup_at >= subtractWeeks(toDate('${ACTIVATION_WEEK}'), 8)
GROUP BY id, name, motion
ORDER BY days DESC, waiting DESC
LIMIT 3`,
    map: (rows) =>
      rows.map((r) => {
        const days = n(r.days);
        const waiting = n(r.waiting);
        return {
          id: String(r.id),
          name: String(r.name),
          why: `${waiting} user${waiting === 1 ? "" : "s"} not at value · ${days} days · ${r.motion}`,
          verb: days > 30 ? "Nudge" : "Assign",
          sev: days > 45 ? "watchful" : "nominal",
        };
      }),
  },

  /* Everything the Activation surface and review state in prose, as numbers. */
  {
    file: "activation.json",
    key: "summary",
    sql: COHORT_SQL,
    map: (rows) => {
      const cur = weekRate(rows, ACTIVATION_WEEK);
      const prior = weekRate(rows, PRIOR_WEEK);
      const byMotion = ["Self-serve", "Sales-led"].map((m) => {
        const c = rows.find((r) => r.wk === ACTIVATION_WEEK && r.motion === m);
        const p = rows.find((r) => r.wk === PRIOR_WEEK && r.motion === m);
        const rate = c && n(c.signups) ? (n(c.reached) / n(c.signups)) * 100 : 0;
        const priorRate = p && n(p.signups) ? (n(p.reached) / n(p.signups)) * 100 : 0;
        return {
          motion: m,
          signups: c ? n(c.signups) : 0,
          reached: c ? n(c.reached) : 0,
          rate: pct(rate),
          delta: pp(rate - priorRate),
          ttv: `${(c ? n(c.ttv_days) : 0).toFixed(1)} days`,
        };
      });
      return {
        rate: pct(cur.rate),
        priorRate: pct(prior.rate),
        delta: pp(cur.rate - prior.rate),
        cohort: `${count(cur.signups)} → ${count(cur.reached)}`,
        ttv: `${cur.ttv.toFixed(1)} days`,
        priorTtv: `${prior.ttv.toFixed(1)} days`,
        ttvDelta: growth(cur.ttv - prior.ttv, 1).replace("%", "d"),
        byMotion,
      };
    },
  },

  /* Spread of activation rate across the cohorts running in this period — the
     "cohort variance" gauge the review shows. */
  {
    file: "activation.json",
    key: "cohortVariance",
    sql: `
SELECT toFloat64(stddevPop(activation_rate) * 100) AS sd,
       toFloat64(avg(activation_rate) * 100) AS mean,
       toUInt32(count()) AS cohorts
FROM fact_cohort_activation
WHERE time_period <= toDate('${ACTIVATION_WEEK}')
  AND time_period > subtractWeeks(toDate('${ACTIVATION_WEEK}'), 8)`,
    map: (rows) => {
      const r = rows[0];
      return {
        spread: `±${n(r.sd).toFixed(1)}pp`,
        mean: pct(n(r.mean)),
        cohorts: n(r.cohorts),
      };
    },
  },
];
