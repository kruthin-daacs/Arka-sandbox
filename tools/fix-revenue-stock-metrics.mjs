#!/usr/bin/env node
//
// Repoints mrr / arr / active_paid_seats onto a point-in-time basis.
//
// THE BUG
// -------
// `contract` is a slowly-changing dimension: one row per contract carrying a
// validity interval [start_at, end_at). It is not an event stream. But the
// entity marks FOUR fields as is_time (start_at, end_at, renewal_at,
// time_period) and the three metrics set no time_field, so the semantic layer
// slices by a start-date column. Grouping an interval table by its start date
// answers "what started this month" — new business — not "what was live".
//
// When first measured, June 2026 reported 50,687.15 MRR across 29 contracts
// while 264 were live, worth 555,967.42 — every headline figure ~11x low, and
// the surface's forward-looking call ("seats decelerating, high confidence")
// the opposite of the truth, because it read a new-business series rather than
// the seat base.
//
// Those figures are illustrative, not current: the warehouse was regenerated on
// 2026-08-29 and the same defect then read ~1.85x rather than ~11x. The ratio
// moves with the data; the defect does not. Run tools/check-truth.mjs for the
// live numbers rather than trusting any figure written down here.
//
// THE FIX
// -------
// Materialise one row per contract per month it was live, point a new entity at
// it with `month` as the ONLY time field, and repoint the three metrics there.
// `status = 'active'` is dropped: it is the CURRENT state, so applying it to
// history retroactively erases contracts that have since churned. The interval
// already decides who was live.
//
// ON end_at
// ---------
// 214 contracts carry status='active' with end_at in the past, so end_at reads
// as a term end that renewals do not extend. Two readings are possible:
//
//   A  live = start_at <= eom AND end_at > eom
//   C  live = start_at <= eom AND (active OR end_at > eom)
//
// This script uses A, on evidence rather than taste: when measured, A
// reconciled far better against the movement table than C. If the backend
// confirms renewals should extend liveness, change LIVE_PREDICATE and re-run —
// the finding holds either way, only the figures move. check-truth.mjs prints
// both readings side by side so the choice stays visible.
//
// WHAT THIS DOES NOT FIX
// ----------------------
// 1. A1 sums across the window, so six monthly snapshots still sum to ~6x the
//    base. There is no semi-additive concept in the model. It does not block
//    us — lib/facts/revenue.ts reads the B1 series and takes the latest point —
//    but the graph's computed_context values stay inflated.
// 2. mrr_movement is not derived from contract — contract state transitions and
//    movement rows disagree on both count and amount — so the bridge stays
//    blocked until that table is regenerated from contract.
//
// USAGE
//   node --env-file=.env.local tools/fix-revenue-stock-metrics.mjs            # dry run
//   node --env-file=.env.local tools/fix-revenue-stock-metrics.mjs --apply
//   node --env-file=.env.local tools/fix-revenue-stock-metrics.mjs --verify
//   node --env-file=.env.local tools/fix-revenue-stock-metrics.mjs --rollback
//
// --apply writes a backup of the current definitions next to this script first,
// and --rollback restores from it.

import { readFile, writeFile } from "node:fs/promises";

const API = (process.env.CONTEXT_API_URL ?? process.env.CONTEXT_MCP_URL ?? "").replace(/\/+$/, "");
const KEY = process.env.CONTEXT_API_KEY ?? "";
const WS = process.env.CONTEXT_WORKSPACE_ID ?? "";
const CH = (process.env.CLICKHOUSE_URL ?? "").replace(/\/+$/, "");
const CH_USER = process.env.CLICKHOUSE_USER ?? "default";
const CH_PASS = process.env.CLICKHOUSE_PASSWORD ?? "";
const DB = process.env.CLICKHOUSE_DATABASE ?? "b2b_new";

const apply = process.argv.includes("--apply");
const verifyOnly = process.argv.includes("--verify");
const rollback = process.argv.includes("--rollback");
const BACKUP = new URL("./.revenue-metrics-backup.json", import.meta.url);

const TABLE = `${DB}.fact_contract_monthly`;
const ENTITY = "contract_monthly";
const SCOPE = "revenue_engine";
// All five point-in-time metrics on `contract`. An audit on 2026-08-29 found
// avg_seat_utilisation_pct and start_mrr sitting on the same broken basis as
// the obvious three — start_mrr especially matters, because it is the natural
// opening balance for the movement bridge. Fixing three and leaving two would
// have looked done while the bridge stayed wrong.
const TOUCHED = ["mrr", "arr", "active_paid_seats", "avg_seat_utilisation_pct", "start_mrr"];

// The one line that encodes the end_at decision. See ON end_at above.
const LIVE_PREDICATE = "toDate(start_at) <= eom AND toDate(end_at) > eom";

// Verification is delegated to tools/check-truth.mjs, which recomputes the
// expected figures from fact_contract on every run. This script used to pin
// them as literals; a warehouse regeneration on 2026-08-29 moved June's base
// from 555,967.42 to 879,401.56 and turned every one of those literals into a
// lie. Ground truth has to be derived, never remembered.

const c = { dim: "\x1b[2m", red: "\x1b[31m", green: "\x1b[32m", yellow: "\x1b[33m", bold: "\x1b[1m", off: "\x1b[0m" };
const say = (s = "") => console.log(s);
const ok = (s, d) => say(`  ${c.green}✓${c.off} ${s}${d ? `${c.dim}  ${d}${c.off}` : ""}`);
const no = (s, d) => say(`  ${c.red}✗${c.off} ${s}${d ? `${c.dim}  ${d}${c.off}` : ""}`);
const step = (s) => say(`\n${c.bold}${s}${c.off}`);

function requireEnv() {
  const missing = Object.entries({ CONTEXT_MCP_URL: API, CONTEXT_API_KEY: KEY, CONTEXT_WORKSPACE_ID: WS })
    .filter(([, v]) => !v)
    .map(([k]) => k);
  if (missing.length) {
    say(`${c.red}missing env: ${missing.join(", ")}${c.off}`);
    say("run with:  node --env-file=.env.local tools/fix-revenue-stock-metrics.mjs");
    process.exit(2);
  }
}

const headers = () => ({ authorization: `Bearer ${KEY}`, "content-type": "application/json" });

async function api(method, path, body) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: headers(),
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(180_000),
  });
  const text = await res.text();
  let parsed = null;
  try { parsed = text ? JSON.parse(text) : null; } catch { /* keep raw */ }
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status} ${text.slice(0, 300)}`);
  return parsed;
}

async function clickhouse(sql) {
  if (!CH) throw new Error("CLICKHOUSE_URL is not set — needed to build the snapshot table");
  const auth = Buffer.from(`${CH_USER}:${CH_PASS}`).toString("base64");
  const res = await fetch(`${CH}/?database=${encodeURIComponent(DB)}`, {
    method: "POST",
    headers: { authorization: `Basic ${auth}`, "content-type": "text/plain" },
    body: sql,
    signal: AbortSignal.timeout(300_000),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`clickhouse -> ${res.status} ${text.slice(0, 400)}`);
  return text;
}

const CREATE_TABLE = `
CREATE TABLE IF NOT EXISTS ${TABLE}
ENGINE = MergeTree ORDER BY (month, contract_id) AS
WITH month_end AS (
  SELECT DISTINCT toLastDayOfMonth(date_day) AS eom
  FROM ${DB}.metricflow_time_spine
)
SELECT toStartOfMonth(eom) AS month,
       eom AS as_of,
       contract_id, account_id, plan_id, status, billing_cycle,
       seat_count, mrr, arr, deal_size_band,
       seats_used, seat_utilisation_pct
FROM month_end
CROSS JOIN ${DB}.fact_contract
WHERE ${LIVE_PREDICATE}`.trim();

const ENTITY_BODY = {
  workspace_id: WS,
  name: ENTITY,
  source: TABLE,
  primary_key: ["month", "contract_id"],
  // `month` is the ONLY is_time field. Four of them on `contract` is what made
  // the default ambiguous and picked a start date in the first place.
  fields: [
    { name: "month", is_time: true },
    { name: "as_of" }, { name: "contract_id" }, { name: "account_id" },
    { name: "plan_id" }, { name: "status" }, { name: "billing_cycle" },
    { name: "seat_count" }, { name: "mrr" }, { name: "arr" },
    { name: "deal_size_band" }, { name: "seats_used" }, { name: "seat_utilisation_pct" },
  ],
};

const metricBody = (name, expression) => ({
  workspace_id: WS,
  scope: SCOPE,
  name,
  type: "simple",
  entity: ENTITY,
  time_field: "month",
  expression: { dialects: [{ dialect: "clickhouse", expression }] },
  // No filters. `status = 'active'` is the CURRENT state — applied to history it
  // retroactively erases contracts that have since churned. The snapshot's
  // interval already decided who was live.
  filters: [],
});

const NEW_METRICS = [
  metricBody("mrr", "SUM(mrr)"),
  metricBody("arr", "SUM(mrr) * 12"),
  metricBody("active_paid_seats", "SUM(seat_count)"),
  metricBody("avg_seat_utilisation_pct", "AVG(seat_utilisation_pct)"),
  // start_mrr is mrr one grain back, so it keeps time_offset_grains. Once the
  // level is point-in-time this becomes a real opening balance rather than the
  // prior month's new business.
  { ...metricBody("start_mrr", "SUM(mrr)"), time_offset_grains: -1 },
];

async function currentDefinitions() {
  const j = await api("GET", `/metric/${encodeURIComponent(WS)}`);
  const all = j?.metrics ?? j?.items ?? j ?? [];
  return all.filter((m) => TOUCHED.includes(m.name));
}

async function seriesFor(metric) {
  const res = await fetch(`${API}/atomic-insights/B1/query`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({
      workspace_id: WS, metric_name: metric,
      fromtime: "2026-01-01", totime: "2026-06-30", timegrain: "month",
    }),
    signal: AbortSignal.timeout(180_000),
  });
  const j = await res.json();
  if (j?.detail) throw new Error(JSON.stringify(j.detail).slice(0, 200));
  return new Map((j.data ?? []).map((r) => [String(r.period).slice(0, 7), r[metric]]));
}

async function verify() {
  const here = new URL("./check-truth.mjs", import.meta.url);
  const { spawn } = await import("node:child_process");
  return await new Promise((resolve) => {
    const child = spawn(process.execPath, [here.pathname], { stdio: "inherit", env: process.env });
    child.on("exit", (code) => resolve(code === 0 ? 0 : 1));
  });
}

async function main() {
  requireEnv();

  if (verifyOnly) process.exit((await verify()) ? 1 : 0);

  if (rollback) {
    step("rollback");
    let saved;
    try {
      saved = JSON.parse(await readFile(BACKUP, "utf8"));
    } catch {
      say(`${c.red}no backup at ${BACKUP.pathname}${c.off} — nothing to restore.`);
      process.exit(2);
    }
    for (const m of saved.metrics) {
      await api("POST", "/metric", { workspace_id: WS, ...m });
      ok(`restored ${m.name}`, `entity ${m.entity}`);
    }
    say(`\n${c.dim}The snapshot table and the ${ENTITY} entity are left in place — they are additive and harmless.${c.off}`);
    return;
  }

  step("current definitions");
  const before = await currentDefinitions();
  for (const m of before) {
    say(`  ${m.name.padEnd(20)} entity=${m.entity} time_field=${m.time_field ?? "(unset → start date)"} filters=${JSON.stringify(m.filters ?? [])}`);
  }

  step("planned change");
  say(`  1. CREATE ${TABLE}${c.dim}  (one row per contract per live month)${c.off}`);
  say(`  2. POST /entity ${ENTITY}${c.dim}  source=${TABLE}, month is the only is_time field${c.off}`);
  for (const m of NEW_METRICS) {
    say(`  3. POST /metric ${m.name.padEnd(18)} ${m.expression.dialects[0].expression} on ${ENTITY} (time_field=month, no filters)`);
  }

  if (!apply) {
    step("dry run");
    say(`  Nothing was written. Re-run with ${c.bold}--apply${c.off} to make the change.`);
    say(`\n${c.yellow}This writes to the shared warehouse and semantic model that the backend team owns.${c.off}`);
    say(`${c.dim}Current definitions are backed up to ${BACKUP.pathname} on --apply; --rollback restores them.${c.off}`);
    say("\nSQL that will run:");
    say(c.dim + CREATE_TABLE.split("\n").map((l) => "    " + l).join("\n") + c.off);
    return;
  }

  step("apply");
  await writeFile(BACKUP, JSON.stringify({ savedAt: new Date().toISOString(), metrics: before }, null, 2));
  ok("backed up current definitions", BACKUP.pathname);

  await clickhouse(CREATE_TABLE);
  const rows = (await clickhouse(`SELECT count(), uniqExact(month) FROM ${TABLE} FORMAT TSV`)).trim().split("\t");
  ok(`built ${TABLE}`, `${rows[0]} row(s) across ${rows[1]} month(s)`);

  try {
    await api("POST", "/entity", ENTITY_BODY);
    ok(`registered entity ${ENTITY}`);
  } catch (error) {
    if (!/exist|conflict|409|duplicate/i.test(error.message)) throw error;
    await api("DELETE", `/entity/${encodeURIComponent(WS)}/${encodeURIComponent(ENTITY)}`);
    await api("POST", "/entity", ENTITY_BODY);
    ok(`replaced entity ${ENTITY}`);
  }

  for (const m of NEW_METRICS) {
    try {
      await api("POST", "/metric", m);
    } catch (error) {
      if (!/exist|conflict|409|duplicate/i.test(error.message)) throw error;
      await api("DELETE", `/metric/${encodeURIComponent(WS)}/${encodeURIComponent(m.name)}`);
      await api("POST", "/metric", m);
    }
    ok(`repointed ${m.name}`, `${m.expression.dialects[0].expression} on ${ENTITY}`);
  }

  const failures = await verify();
  say();
  if (failures) {
    say(`${c.red}Applied, but verification failed.${c.off} Run --rollback to restore the previous definitions.`);
    process.exit(1);
  }
  say(`${c.green}Done.${c.off} Re-run ${c.bold}npm run check${c.off} and ${c.bold}npm run smoke${c.off} — and redo the ARR plan line,`);
  say("which was derived from the broken series and is now meaningless.");
}

main().catch((error) => {
  say(`\n${c.red}failed:${c.off} ${error.message}`);
  say(`${c.dim}Nothing further was written. If metrics were already repointed, --rollback restores them.${c.off}`);
  process.exit(1);
});
