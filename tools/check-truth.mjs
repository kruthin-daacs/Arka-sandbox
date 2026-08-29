#!/usr/bin/env node

// Are the numbers TRUE?
//
// Every other check in this repo asks whether the stack is self-consistent:
// does the chrome match the facts, do the splits sum to the headline, is the
// period the window's latest. All of them were green on the day the surface was
// reporting an ARR of 608,245.80 against a real figure of 6,671,609.04.
//
// Coherence is not correctness. This script is the only one that goes AROUND
// the semantic layer, computes the answer straight from the warehouse, and
// asserts the metrics agree. It is the check that would have caught the
// start_at slicing on day one.
//
//   node --env-file=.env.local tools/check-truth.mjs
//   node --env-file=.env.local tools/check-truth.mjs --months 12
//
// Read-only against both the backend and ClickHouse. Exit 2 means "cannot
// test" (no credentials, warehouse unreachable) so it is never confused with
// "tested and wrong".
//
// WHY IT FAILS TODAY
// ------------------
// mrr / arr / active_paid_seats are defined on the `contract` entity, which
// carries a validity interval [start_at, end_at). The entity marks FOUR fields
// is_time and the metrics set no time_field, so the layer slices by a start
// date — answering "what started this month" rather than "what was live". The
// fix is a monthly snapshot; see tools/fix-revenue-stock-metrics.mjs.
//
// ON end_at
// ---------
// 214 contracts carry status='active' with end_at already past, so end_at reads
// as a term end that renewals do not extend. This asserts against that reading
// (PRIMARY below) because it reconciles far better against the movement table,
// and reports the alternative alongside so the choice stays visible rather than
// buried. The metrics are ~11x low under one reading and ~17x under the other;
// the assertion does not depend on which is chosen.

const CH = (process.env.CLICKHOUSE_URL ?? "").replace(/\/+$/, "");
const CH_USER = process.env.CLICKHOUSE_USER ?? "default";
const CH_PASS = process.env.CLICKHOUSE_PASSWORD ?? "";
const DB = process.env.CLICKHOUSE_DATABASE ?? "b2b_new";
const API = (process.env.CONTEXT_API_URL ?? process.env.CONTEXT_MCP_URL ?? "").replace(/\/+$/, "");
// The deployed backend takes no credential — lib/context/client.ts sends none
// either. Kept optional so this keeps working if that ever changes.
const KEY = process.env.CONTEXT_API_KEY ?? "";
const WS = process.env.CONTEXT_WORKSPACE_ID ?? "";

const monthsArg = process.argv.indexOf("--months");
const MONTHS = monthsArg > -1 ? Number(process.argv[monthsArg + 1]) : 6;

// Which contracts count as live at a month end. See ON end_at above.
const PRIMARY = "toDate(start_at) <= eom AND toDate(end_at) > eom";
const ALTERNATIVE = "toDate(start_at) <= eom AND (status = 'active' OR toDate(end_at) > eom)";

const dim = (s) => `\x1b[2m${s}\x1b[0m`;
const red = (s) => `\x1b[31m${s}\x1b[0m`;
const green = (s) => `\x1b[32m${s}\x1b[0m`;
const yellow = (s) => `\x1b[33m${s}\x1b[0m`;
const bold = (s) => `\x1b[1m${s}\x1b[0m`;

let failures = 0;
let passes = 0;

const ok = (name, detail) => { passes += 1; console.log(`  ${green("✓")} ${name}${detail ? dim(`  ${detail}`) : ""}`); };
const bad = (name, why) => { failures += 1; console.log(`  ${red("✗")} ${name}`); console.log(`      ${red(why)}`); };
const section = (t) => console.log(bold(`\n${t}`));
const money = (n) => (n === null || n === undefined ? "—" : Number(n).toLocaleString("en-US", { maximumFractionDigits: 2 }));

function cannotTest(why) {
  console.error(`${yellow("cannot test")} — ${why}`);
  process.exit(2);
}

async function warehouse(sql) {
  const auth = Buffer.from(`${CH_USER}:${CH_PASS}`).toString("base64");
  const res = await fetch(`${CH}/?database=${encodeURIComponent(DB)}`, {
    method: "POST",
    headers: { authorization: `Basic ${auth}`, "content-type": "text/plain" },
    body: sql,
    signal: AbortSignal.timeout(120_000),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`clickhouse ${res.status}: ${text.slice(0, 300)}`);
  return text.trim();
}

// TSV in, array of objects out — keeps the SQL readable and avoids a JSON dependency.
async function rows(sql, columns) {
  const text = await warehouse(`${sql} FORMAT TSV`);
  if (!text) return [];
  return text.split("\n").map((line) => {
    const cells = line.split("\t");
    return Object.fromEntries(columns.map((c, i) => [c, cells[i]]));
  });
}

async function backendSeries(metric, from, to) {
  const res = await fetch(`${API}/atomic-insights/B1/query`, {
    method: "POST",
    headers: { ...(KEY ? { authorization: `Bearer ${KEY}` } : {}), "content-type": "application/json" },
    body: JSON.stringify({ workspace_id: WS, metric_name: metric, fromtime: from, totime: to, timegrain: "month" }),
    signal: AbortSignal.timeout(180_000),
  });
  const j = await res.json();
  if (j?.detail) throw new Error(JSON.stringify(j.detail).slice(0, 200));
  return new Map((j.data ?? []).map((r) => [String(r.period).slice(0, 7), Number(r[metric])]));
}

if (!CH) cannotTest("CLICKHOUSE_URL is not set — this check needs warehouse access to know the truth");
if (!API || !WS) cannotTest("CONTEXT_MCP_URL and CONTEXT_WORKSPACE_ID must both be set");

// ── the window ────────────────────────────────────────────────────────────
//
// Anchored on the revenue context graph's own window, so this checks exactly
// the months the surface reads. Anchoring on the clock instead would drift away
// from the graph and start comparing periods the product never shows.

section("window");

let months;
try {
  const res = await fetch(`${API}/context-graphs?workspace_id=${encodeURIComponent(WS)}`, {
    headers: KEY ? { authorization: `Bearer ${KEY}` } : {},
    signal: AbortSignal.timeout(60_000),
  });
  const graphs = await res.json();
  const revenue = (Array.isArray(graphs) ? graphs : []).find(
    (g) => /revenue/i.test(g?.context_data?.space_name ?? ""),
  );
  if (!revenue) throw new Error("no revenue context graph in this workspace");

  const { fromtime, totime } = revenue.context_data;
  if (!fromtime || !totime) throw new Error("the revenue graph declares no window");

  const spine = await rows(
    `SELECT formatDateTime(toStartOfMonth(eom),'%Y-%m') AS m, toString(eom) AS eom_s FROM (
       SELECT DISTINCT toLastDayOfMonth(date_day) AS eom FROM ${DB}.metricflow_time_spine
       WHERE eom >= toDate('${fromtime}') AND eom <= toDate('${totime}')
     ) ORDER BY eom DESC LIMIT ${MONTHS}`,
    ["m", "eom_s"],
  );
  months = spine.reverse().map((r) => ({ m: r.m, eom: r.eom_s }));
  if (!months.length) throw new Error(`no months in the graph's window ${fromtime}..${totime}`);
  ok("taken from the revenue context graph", `${months[0].m} → ${months.at(-1).m}  (${months.length} month(s))`);
} catch (error) {
  cannotTest(`could not resolve the window — ${error.message}`);
}

const from = `${months[0].m}-01`;
const to = months.at(-1).eom;

// ── ground truth ──────────────────────────────────────────────────────────

section("ground truth from the warehouse");

const truth = new Map();
try {
  const caseFor = (pred, field, agg, tag) =>
    months.map((m) => `${agg}If(${field}, ${pred.replaceAll("eom", `toDate('${m.eom}')`)}) AS ${tag}_${m.m.replace("-", "_")}`).join(", ");

  const [primary] = await rows(
    `SELECT ${caseFor(PRIMARY, "mrr", "sum", "mrr")}, ${caseFor(PRIMARY, "seat_count", "sum", "seats")}, ` +
      `${caseFor(PRIMARY, "1", "count", "n")}, ${caseFor(PRIMARY, "seat_utilisation_pct", "avg", "util")} FROM ${DB}.fact_contract`,
    [
      ...months.map((m) => `mrr_${m.m}`),
      ...months.map((m) => `seats_${m.m}`),
      ...months.map((m) => `n_${m.m}`),
      ...months.map((m) => `util_${m.m}`),
    ].map((c) => c.replace(/(\d{4})-(\d{2})$/, "$1_$2")),
  );
  for (const m of months) {
    truth.set(m.m, {
      mrr: Number(primary[`mrr_${m.m.replace("-", "_")}`]),
      seats: Number(primary[`seats_${m.m.replace("-", "_")}`]),
      contracts: Number(primary[`n_${m.m.replace("-", "_")}`]),
      util: Number(primary[`util_${m.m.replace("-", "_")}`]),
    });
  }
  const last = truth.get(months.at(-1).m);
  ok("point-in-time base computed", `${months.at(-1).m}: ${money(last.mrr)} MRR across ${last.contracts} live contract(s)`);
} catch (error) {
  cannotTest(`could not compute ground truth — ${error.message}`);
}

// Report the alternative reading so the end_at decision stays visible.
try {
  const eom = months.at(-1).eom;
  const [alt] = await rows(
    `SELECT toString(round(sumIf(mrr, ${ALTERNATIVE.replaceAll("eom", `toDate('${eom}')`)}),2)) AS mrr FROM ${DB}.fact_contract`,
    ["mrr"],
  );
  const primary = truth.get(months.at(-1).m).mrr;
  console.log(dim(`      end_at reading: term-end ${money(primary)} · renewals-extend ${money(Number(alt.mrr))}`));
} catch { /* informational only */ }

// ── the assertion that matters ────────────────────────────────────────────

section("do the metrics tell the truth?");

const TOLERANCE = 0.005; // half a percent absorbs rounding, not a basis error

// All five point-in-time metrics on `contract`. avg_seat_utilisation_pct and
// start_mrr were missed on the first pass because nothing on the surface shows
// them prominently — but start_mrr is the bridge's opening balance, so a wrong
// one is a wrong bridge. start_mrr is checked separately below: it carries
// time_offset_grains, so its expected value is the PRIOR month's level.
for (const [metric, pick, label] of [
  ["mrr", (t) => t.mrr, "MRR"],
  ["arr", (t) => t.mrr * 12, "ARR"],
  ["active_paid_seats", (t) => t.seats, "seats"],
  ["avg_seat_utilisation_pct", (t) => t.util, "average seat utilisation"],
]) {
  let series;
  try {
    series = await backendSeries(metric, from, to);
  } catch (error) {
    bad(`${metric} is readable`, error.message);
    continue;
  }

  const wrong = [];
  for (const m of months) {
    const want = pick(truth.get(m.m));
    const got = series.get(m.m);
    if (got === undefined) { wrong.push(`${m.m}: missing`); continue; }
    const drift = want === 0 ? Math.abs(got) : Math.abs(got - want) / Math.abs(want);
    if (drift > TOLERANCE) wrong.push(`${m.m}: ${money(got)} vs ${money(want)} (${(got / want).toFixed(2)}x)`);
  }

  if (wrong.length === 0) {
    const m = months.at(-1).m;
    ok(`${metric} matches the warehouse`, `${months.length} month(s), e.g. ${m} = ${money(pick(truth.get(m)))}`);
  } else {
    bad(
      `${metric} matches the warehouse`,
      `${wrong.length}/${months.length} month(s) wrong — ${label} is not the live base. ` +
        `${wrong.slice(0, 3).join("; ")}${wrong.length > 3 ? `; +${wrong.length - 3} more` : ""}`,
    );
  }
}

// start_mrr is defined as mrr with time_offset_grains: -1, so by construction
// start_mrr[M] must equal the point-in-time level at M-1. It is the bridge's
// opening balance; if it drifts, the bridge silently rests on a wrong opening.
try {
  const series = await backendSeries("start_mrr", from, to);
  const wrong = [];
  for (let i = 1; i < months.length; i += 1) {
    const want = truth.get(months[i - 1].m).mrr;
    const got = series.get(months[i].m);
    if (got === undefined) { wrong.push(`${months[i].m}: missing`); continue; }
    const drift = Math.abs(got - want) / Math.abs(want || 1);
    if (drift > TOLERANCE) wrong.push(`${months[i].m}: ${money(got)} vs ${money(want)}`);
  }
  if (wrong.length === 0) ok("start_mrr is the prior period's level", `${months.length - 1} month(s)`);
  else {
    bad(
      "start_mrr is the prior period's level",
      `${wrong.length}/${months.length - 1} month(s) wrong — the bridge's opening balance is not the prior level. ` +
        `${wrong.slice(0, 3).join("; ")}`,
    );
  }
} catch (error) {
  bad("start_mrr is the prior period's level", error.message);
}

// arpu is derived, so it cannot be right if its inputs are wrong — but it can
// be wrong on its own if the formula drifts. Worth its own line.
try {
  const arpu = await backendSeries("arpu", from, to);
  const m = months.at(-1).m;
  const t = truth.get(m);
  const want = t.mrr / t.seats;
  const got = arpu.get(m);
  const drift = got === undefined ? 1 : Math.abs(got - want) / want;
  if (drift <= TOLERANCE) ok("arpu matches the warehouse", `${m} = ${want.toFixed(4)}`);
  else bad("arpu matches the warehouse", `${m}: ${got ?? "missing"} vs ${want.toFixed(4)}`);
} catch (error) {
  bad("arpu is readable", error.message);
}

// ── control ───────────────────────────────────────────────────────────────
//
// A check that only ever fails teaches nothing. net_new_mrr is a genuine flow
// metric on an event table, so it should already agree with the warehouse. If
// this line goes red the fault is in the comparison here, not in the metrics —
// and the failures above should not be believed until it is green again.

section("control");

try {
  const raw = await rows(
    `SELECT formatDateTime(toStartOfMonth(occurred_at),'%Y-%m') AS m,
            toString(round(sumIf(mrr_delta_usd, movement_type != 'renew'),2)) AS v
     FROM ${DB}.fact_mrr_movement
     WHERE occurred_at >= '${from}' AND occurred_at <= '${to}'
     GROUP BY m ORDER BY m`,
    ["m", "v"],
  );
  const want = new Map(raw.map((r) => [r.m, Number(r.v)]));
  const got = await backendSeries("net_new_mrr", from, to);
  const off = [...want].filter(([m, v]) => {
    const g = got.get(m);
    return g === undefined || Math.abs(g - v) > 0.5;
  });
  if (off.length === 0) {
    ok("net_new_mrr already agrees", `${want.size} month(s) — the comparison is sound`);
  } else {
    bad(
      "net_new_mrr already agrees",
      `${off.length}/${want.size} month(s) differ on a metric that should already match — ` +
        "distrust the failures above; the fault is likely in this check, not the model",
    );
  }
} catch (error) {
  bad("net_new_mrr already agrees", `control could not run — ${error.message}`);
}

// ── flows against the level ───────────────────────────────────────────────
//
// A bridge is only honest if the movers add up to the move. This is the second
// backend defect and is independent of the first: even with a correct level,
// mrr_movement is not derived from contract.

section("do the flows explain the level?");

try {
  const flows = await rows(
    `SELECT formatDateTime(toStartOfMonth(occurred_at),'%Y-%m') AS m,
            toString(round(sumIf(mrr_delta_usd, movement_type != 'renew'),2)) AS net
     FROM ${DB}.fact_mrr_movement
     WHERE occurred_at >= '${from}' AND occurred_at <= '${to}'
     GROUP BY m ORDER BY m`,
    ["m", "net"],
  );
  const netBy = new Map(flows.map((r) => [r.m, Number(r.net)]));

  const misses = [];
  for (let i = 1; i < months.length; i += 1) {
    const m = months[i].m;
    const levelDelta = truth.get(m).mrr - truth.get(months[i - 1].m).mrr;
    const net = netBy.get(m);
    if (net === undefined) { misses.push(`${m}: no movement rows`); continue; }
    const gap = net - levelDelta;
    if (Math.abs(gap) > Math.max(1, Math.abs(levelDelta) * 0.01)) {
      misses.push(`${m}: flows ${money(net)} vs level move ${money(levelDelta)} (gap ${money(gap)})`);
    }
  }

  if (misses.length === 0) {
    ok("movement flows reconcile to the level", `${months.length - 1} month(s)`);
  } else {
    bad(
      "movement flows reconcile to the level",
      `${misses.length}/${months.length - 1} month(s) do not — the bridge cannot close. ` +
        `${misses.slice(0, 3).join("; ")}${misses.length > 3 ? `; +${misses.length - 3} more` : ""}`,
    );
  }
} catch (error) {
  bad("movement flows reconcile to the level", `could not compare — ${error.message}`);
}

// ── coverage ──────────────────────────────────────────────────────────────
//
// A metric that silently stops short of the current period is worse than one
// that errors: it degrades a guardrail to "no verdict" with no other signal.

section("does every metric reach the current period?");

const CURRENT = months.at(-1).m;
for (const metric of ["mrr", "arr", "active_paid_seats", "net_new_mrr", "net_burn", "burn_multiple"]) {
  try {
    const series = await backendSeries(metric, from, to);
    if (series.has(CURRENT)) ok(`${metric} reaches ${CURRENT}`, `${series.size} row(s)`);
    else {
      const last = [...series.keys()].sort().at(-1) ?? "(none)";
      bad(`${metric} reaches ${CURRENT}`, `series stops at ${last} — ${series.size} row(s), missing the current period`);
    }
  } catch (error) {
    bad(`${metric} reaches ${CURRENT}`, error.message);
  }
}

// ── summary ───────────────────────────────────────────────────────────────

console.log();
if (failures) {
  console.log(`${red(`${failures} failed`)}, ${passes} passed`);
  console.log(dim("The stack can be perfectly self-consistent and still be wrong."));
  console.log(dim("See tools/fix-revenue-stock-metrics.mjs for the metric definitions this expects."));
  process.exit(1);
}
console.log(`${green(`${passes} passed`)} ${dim("— the surface's numbers are the warehouse's numbers")}`);
