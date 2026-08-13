/**
 * The Revenue engine's datasets, as (SQL, mapper) pairs.
 *
 * This module is the contract that makes mock/*.json a faithful stand-in for
 * the warehouse: tools/refresh-fixtures.mjs and the eventual runtime path both
 * import THESE definitions, so a fixture cannot drift from what a live query
 * would return. Changing a number on screen means changing the SQL here, never
 * the JSON.
 */
import { count, growth, money, pct, pp } from "../format.ts";
import { CURRENT_MONTH, PRIOR_MONTH, severityFor } from "./period.ts";

export interface Dataset {
  /** Which mock file the result is written into. */
  file: "surface.json" | "threads.json" | "activation.json";
  /** Top-level key in that file, replaced wholesale. */
  key: string;
  sql: string;
  map: (rows: Record<string, string | number | null>[]) => unknown;
}

const n = (v: unknown) => Number(v ?? 0);

/** Float64 sums carry binary noise; fixtures should be stable and diffable. */
const round2 = (v: number) => Math.round(v * 100) / 100;

/**
 * Monthly movements, bucketed into the four movers the bridge draws, with the
 * opening and closing balance carried by a window function.
 *
 * The six movement_type values collapse to four: new + reactivate are both
 * revenue arriving, expand + renew are both revenue growing on existing
 * accounts (renew is a positive uplift in this dataset, not a flat renewal).
 * Verified to reconcile: opening + the four movers = closing, to the dollar.
 *
 * The level is derived from this ledger rather than from fact_seat because the
 * two disagree by ~9.4x. A bridge whose bars do not add up to its own closing
 * balance is worse than no bridge, so both come from one source.
 */
const MONTHLY = `
WITH monthly AS (
  SELECT toStartOfMonth(time_period) AS mo,
         sumIf(mrr_delta_usd, movement_type IN ('new','reactivate')) AS new_mrr,
         sumIf(mrr_delta_usd, movement_type IN ('expand','renew'))   AS expansion,
         sumIf(mrr_delta_usd, movement_type = 'contract')            AS contraction,
         sumIf(mrr_delta_usd, movement_type = 'churn')               AS churn,
         sum(mrr_delta_usd)                                          AS net
  FROM fact_mrr_movement
  GROUP BY mo
),
balanced AS (
  SELECT mo, new_mrr, expansion, contraction, churn, net,
         sum(net) OVER (ORDER BY mo ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING) AS opening,
         sum(net) OVER (ORDER BY mo) AS closing
  FROM monthly
)`;

/** Both reporting months, with retention derived off the opening balance. */
const SUMMARY_SQL = `${MONTHLY}
-- The output column must not be aliased "mo": ClickHouse resolves aliases
-- inside WHERE, so aliasing toString(mo) to mo would make the month filter
-- compare a String against Dates and silently match nothing.
SELECT toString(mo) AS month,
       toFloat64(opening) AS opening, toFloat64(new_mrr) AS new_mrr,
       toFloat64(expansion) AS expansion, toFloat64(contraction) AS contraction,
       toFloat64(churn) AS churn, toFloat64(closing) AS closing,
       toFloat64((opening + expansion + contraction + churn) / opening * 100) AS nrr,
       toFloat64((opening + contraction + churn) / opening * 100) AS grr,
       toFloat64(-churn / opening * 100) AS churn_rate
FROM balanced
WHERE mo IN (toDate('${PRIOR_MONTH}'), toDate('${CURRENT_MONTH}'))
ORDER BY mo`;

const pick = (rows: Record<string, string | number | null>[]) => ({
  prior: rows[0],
  cur: rows[1],
});

export const REVENUE_DATASETS: Dataset[] = [
  /* The goal block: the level, its annualised form, and the factor line. ARPU
     is MRR / paid seats by definition, so the factor line multiplies out to the
     headline even though seat_mrr sums to something else entirely. */
  {
    file: "surface.json",
    key: "goal",
    sql: `${MONTHLY}
SELECT toFloat64(b.closing) AS mrr,
       toUInt32((SELECT count() FROM fact_seat
                 WHERE is_paid = 1 AND activated_at < addMonths(toDate('${CURRENT_MONTH}'),1)
                   AND (churned_at IS NULL OR churned_at >= addMonths(toDate('${CURRENT_MONTH}'),1)))) AS paid_seats
FROM balanced AS b WHERE b.mo = toDate('${CURRENT_MONTH}')`,
    map: (rows) => {
      const r = rows[0];
      const mrr = n(r.mrr);
      const seats = n(r.paid_seats);
      return {
        label: "Recurring revenue",
        value: money(mrr),
        arr: money(mrr * 12),
        seats,
        factor: `≈ ${count(seats)} active paid seats × $${Math.round(mrr / seats)} ARPU`,
      };
    },
  },

  /* Guardrails. The third is the model's "Burn multiple"; fact_cash reports a
     positive net change every month in this dataset, so there is no burn to
     divide by and the honest reading is that cash is growing. */
  {
    file: "surface.json",
    key: "guardrails",
    sql: `${MONTHLY}
SELECT toFloat64(b.closing - b.opening) AS net_new,
       toFloat64((b.opening + b.expansion + b.contraction + b.churn) / b.opening * 100) AS nrr,
       toFloat64((SELECT net_change_usd FROM fact_cash WHERE time_period = toDate('${CURRENT_MONTH}') LIMIT 1)) AS cash_net_change
FROM balanced AS b WHERE b.mo = toDate('${CURRENT_MONTH}')`,
    map: (rows) => {
      const r = rows[0];
      const netNew = n(r.net_new);
      const nrr = n(r.nrr);
      const cash = n(r.cash_net_change);
      return [
        {
          id: "nnmrr",
          label: "Net New MRR",
          val: money(netNew, { signed: true }),
          sev: severityFor("netNewMrr", netNew),
        },
        { id: "nrr", label: "NRR", val: pct(nrr), sev: severityFor("nrr", nrr) },
        {
          id: "burn",
          label: "Burn multiple",
          val: cash >= 0 ? "cash positive" : money(-cash),
          sev: cash >= 0 ? "nominal" : "watchful",
        },
      ];
    },
  },

  /* The bridge: opening, the four movers, closing. */
  {
    file: "surface.json",
    key: "bridge",
    sql: `${MONTHLY}
SELECT toFloat64(opening) AS opening, toFloat64(new_mrr) AS new_mrr,
       toFloat64(expansion) AS expansion, toFloat64(contraction) AS contraction,
       toFloat64(churn) AS churn, toFloat64(closing) AS closing
FROM balanced WHERE mo = toDate('${CURRENT_MONTH}')`,
    map: (rows) => {
      const r = rows[0];
      const step = (name: string, kind: string, val: number) => ({
        name,
        kind,
        val: round2(Math.abs(val)),
        label: money(val, { signed: kind === "pos" || kind === "neg" }),
      });
      return [
        step("Opening", "full", n(r.opening)),
        step("New", "pos", n(r.new_mrr)),
        step("Expansion", "pos", n(r.expansion)),
        step("Contraction", "neg", n(r.contraction)),
        step("Churn", "neg", n(r.churn)),
        step("Closing", "full", n(r.closing)),
      ];
    },
  },

  /* Who moved it: each mover's segment split, as a share of that mover. */
  {
    file: "surface.json",
    key: "segComposition",
    sql: `
SELECT multiIf(movement_type IN ('new','reactivate'), 'New',
               movement_type IN ('expand','renew'), 'Expansion',
               movement_type = 'contract', 'Contraction', 'Churn') AS bucket,
       segment,
       toFloat64(sum(abs(mrr_delta_usd))) AS amount
FROM fact_mrr_movement
WHERE time_period = toDate('${CURRENT_MONTH}')
GROUP BY bucket, segment`,
    map: (rows) => {
      const order = ["New", "Expansion", "Contraction", "Churn"];
      const label: Record<string, string> = {
        SMB: "smb",
        "Mid-market": "mid",
        Enterprise: "ent",
      };
      return order
        .map((bucket) => {
          const mine = rows.filter((r) => r.bucket === bucket);
          const total = mine.reduce((s, r) => s + n(r.amount), 0);
          if (!total) return null;
          const share: Record<string, number> = { smb: 0, mid: 0, ent: 0 };
          for (const r of mine) {
            const k = label[String(r.segment)];
            if (k) share[k] = Math.round((n(r.amount) / total) * 100);
          }
          const lead = (Object.entries(share).sort((a, b) => b[1] - a[1])[0] ?? ["smb"])[0];
          const leadName: Record<string, string> = {
            smb: "SMB-led",
            mid: "Mid-led",
            ent: "Ent-led",
          };
          return { k: bucket, lead: leadName[lead], ...share };
        })
        .filter(Boolean);
    },
  },

  /* Needs you today. One row per reason the design draws: a collapsing
     account, an account out of seats, and a renewal nobody owns. The verb and
     the resolved-state wording are per-reason product copy, not warehouse
     rows, so they are written here beside the query that finds the row. */
  {
    file: "surface.json",
    key: "worklist",
    sql: `
SELECT 'at-risk' AS reason, a.account_id AS id, a.account_name AS name,
       toFloat64(h.score) AS a_num, toFloat64(h.dau_mau_ratio) AS b_num, h.health_band AS extra
FROM fact_health_score_snapshot AS h
INNER JOIN dim_account AS a ON a.account_id = h.account_id
WHERE h.week_start = (SELECT max(week_start) FROM fact_health_score_snapshot
                      WHERE week_start < addMonths(toDate('${CURRENT_MONTH}'),1))
ORDER BY h.score ASC LIMIT 1
UNION ALL
SELECT 'seat-limit', a.account_id, a.account_name,
       toFloat64(c.seats_used), toFloat64(c.seat_count), c.utilisation_band
FROM fact_contract AS c
INNER JOIN dim_account AS a ON a.account_id = c.account_id
WHERE c.utilisation_band = 'at limit' AND c.status = 'active'
ORDER BY c.mrr DESC LIMIT 1
UNION ALL
SELECT 'renewal-unowned', a.account_id, a.account_name,
       toFloat64(dateDiff('day', addDays(addMonths(toDate('${CURRENT_MONTH}'),1),-20), toDate(c.renewal_at))),
       toFloat64(c.mrr), toString(toDate(c.renewal_at))
FROM fact_contract AS c
INNER JOIN dim_account AS a ON a.account_id = c.account_id
WHERE a.csm_owner_id IS NULL
  AND toDate(c.renewal_at) >= addDays(addMonths(toDate('${CURRENT_MONTH}'),1),-20)
ORDER BY c.renewal_at ASC LIMIT 1`,
    map: (rows) => {
      const copy: Record<string, { verb: string; done: string }> = {
        "at-risk": { verb: "Reach out", done: "Reached out — logged to CRM" },
        "seat-limit": { verb: "Propose upgrade", done: "Upgrade proposed" },
        "renewal-unowned": { verb: "Assign", done: "Assigned to you" },
      };
      return rows.map((r) => {
        const reason = String(r.reason);
        const a = n(r.a_num);
        const b = n(r.b_num);
        let why = "";
        let sev = "nominal";
        if (reason === "at-risk") {
          why = `At risk — health ${a.toFixed(1)}, ${b === 0 ? "no active users" : `DAU/MAU ${b.toFixed(2)}`}.`;
          sev = severityFor("healthScore", a);
        } else if (reason === "seat-limit") {
          why = `Hit seat limit — ${count(a)} of ${count(b)} seats in use.`;
          sev = "watchful";
        } else {
          why = `Renews in ${count(a)} days — no owner assigned.`;
          sev = "nominal";
        }
        return {
          id: String(r.id),
          name: String(r.name),
          why,
          sev,
          verb: copy[reason].verb,
          done: copy[reason].done,
        };
      });
    },
  },

  /* The review's bridge reads one level up: how net-new itself changed, so
     every bar is a delta against the prior month. */
  {
    file: "threads.json",
    key: "reviewBridge",
    sql: SUMMARY_SQL,
    map: (rows) => {
      const { prior, cur } = pick(rows);
      const d = (k: string) => n(cur[k]) - n(prior[k]);
      const priorNet = n(prior.closing) - n(prior.opening);
      const curNet = n(cur.closing) - n(cur.opening);
      const step = (name: string, kind: string, val: number) => ({
        name,
        kind: val === 0 && kind !== "full" ? "flat" : kind,
        val: round2(Math.abs(val)),
        label: val === 0 && kind !== "full" ? "flat" : money(val, { signed: kind !== "full" }),
      });
      return [
        step("July", "full", priorNet),
        step("New", d("new_mrr") >= 0 ? "pos" : "neg", d("new_mrr")),
        step("Expansion", d("expansion") >= 0 ? "pos" : "neg", d("expansion")),
        step("Contraction", d("contraction") >= 0 ? "pos" : "neg", d("contraction")),
        step("Churn", d("churn") >= 0 ? "pos" : "neg", d("churn")),
        step("August", "full", curNet),
      ];
    },
  },

  /* The accounts behind the churn line, largest loss first. */
  {
    file: "threads.json",
    key: "churnAccounts",
    sql: `
SELECT a.account_name AS name, toFloat64(sum(m.mrr_delta_usd)) AS amount
FROM fact_mrr_movement AS m
INNER JOIN dim_account AS a ON a.account_id = m.account_id
WHERE m.time_period = toDate('${CURRENT_MONTH}') AND m.movement_type = 'churn'
GROUP BY name ORDER BY amount ASC LIMIT 3`,
    map: (rows) => rows.map((r) => `${r.name} ${money(n(r.amount), { signed: true })}`),
  },
];

/** Everything the review and focus threads state in prose, as numbers. */
export const REVENUE_SUMMARY: Dataset = {
  file: "threads.json",
  key: "revenueSummary",
  sql: SUMMARY_SQL,
  map: (rows) => {
    const { prior, cur } = pick(rows);
    const curNet = n(cur.closing) - n(cur.opening);
    const priorNet = n(prior.closing) - n(prior.opening);
    const curGrowth = (curNet / n(cur.opening)) * 100;
    const priorGrowth = (priorNet / n(prior.opening)) * 100;
    return {
      landed: {
        mrr: money(n(cur.closing)),
        netNew: money(curNet, { signed: true }),
        growth: growth(curGrowth),
        priorNetNew: money(priorNet, { signed: true }),
        priorGrowth: growth(priorGrowth),
        deltaPp: pp(curGrowth - priorGrowth),
      },
      kept: {
        nrr: pct(n(cur.nrr)),
        priorNrr: pct(n(prior.nrr)),
        grr: pct(n(cur.grr)),
        priorGrr: pct(n(prior.grr)),
      },
      churn: {
        value: money(Math.abs(n(cur.churn))),
        rate: pct(n(cur.churn_rate), 2),
        priorValue: money(Math.abs(n(prior.churn))),
        priorRate: pct(n(prior.churn_rate), 2),
        delta: money(Math.abs(n(cur.churn)) - Math.abs(n(prior.churn)), { signed: true }),
        rateDelta: pp(n(cur.churn_rate) - n(prior.churn_rate), 2),
      },
      reconciliation: {
        new: money(n(cur.new_mrr) - n(prior.new_mrr), { signed: true }),
        expansion: money(n(cur.expansion) - n(prior.expansion), { signed: true }),
        contraction: money(n(cur.contraction) - n(prior.contraction), { signed: true }),
        churn: money(n(cur.churn) - n(prior.churn), { signed: true }),
        net: money(curNet - priorNet, { signed: true }),
      },
    };
  },
};
