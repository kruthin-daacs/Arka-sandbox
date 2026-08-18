#!/usr/bin/env node
/**
 * Author Arka's two decision scopes on a Context Intelligence backend.
 *
 *   node --env-file=.env.local tools/setup-context-graphs.mjs --dry
 *   node --env-file=.env.local tools/setup-context-graphs.mjs
 *
 * WHY THIS TALKS TO 8090 AND NOT THE MCP MIRROR. Everything the app does at
 * runtime goes through the mirror, on purpose. But the mirror is read-only for
 * context graphs — it exposes GET /context/decisions and nothing that writes —
 * so authoring has to go to context_intelligence itself. That split is correct:
 * creating a decision scope is a setup act, not something a screen does.
 *
 * WHAT IT NEEDS FIRST. The graphs below name the metrics in
 * `workspaces/ws_b2b_new/semantic` — activation_metrics.yaml and
 * revenue_engine_metrics.yaml. The deployed container image predates that
 * folder and carries only `ws_test_b2b_new`, whose revenue metrics do not
 * exist. So the order is:
 *
 *   1. cd ../Context-Intelligence && ./run.sh      (rebuilds the image with ws_b2b_new)
 *   2. node --env-file=.env.local tools/setup-context-graphs.mjs
 *   3. point CONTEXT_WORKSPACE_ID at the workspace id this prints
 *
 * Creation is rejected by the service if any metric or dimension name is wrong,
 * which is the check that makes this file trustworthy: it cannot half-succeed
 * into a graph that names a metric the semantic layer does not have.
 */
const API = (process.env.CONTEXT_API_URL ?? "http://localhost:8090").replace(/\/+$/, "");
const dry = process.argv.includes("--dry");

/* The warehouse the workspace reads. Same credentials the app's own fixture
   refresh uses, so both halves of the sandbox point at one database. */
const CLICKHOUSE = {
  host: (process.env.CLICKHOUSE_URL ?? "").replace(/^https?:\/\//, "").split(":")[0],
  port: Number((process.env.CLICKHOUSE_URL ?? "").split(":")[2] ?? 8123),
  user: process.env.CLICKHOUSE_USER ?? "default",
  password: process.env.CLICKHOUSE_PASSWORD ?? "",
  database: process.env.CLICKHOUSE_DATABASE ?? "b2b_new",
  secure: false,
};

const WORKSPACE = { name: "arka_b2b_new", semantic_yaml_path: "ws_b2b_new/semantic" };

/**
 * The window every figure on these graphs is computed for.
 *
 * Finalizing computes and PERSISTS a value per metric for exactly this period,
 * and those stored figures are what Arka renders when the warehouse is
 * unreachable. So this is not a default to skim past — it decides what "now"
 * means on every screen until the graph is updated.
 */
const WINDOW = { fromtime: "2025-06-01", totime: "2025-06-30" };

/**
 * EXPECTED CONVERSION IS A BUSINESS DECLARATION, NOT A MEASUREMENT, and it is
 * the one thing in this file the semantic layer cannot supply. Left null on
 * purpose: a made-up target would drive the funnel's "leaking at" marker and
 * the H2 reading, and the screen would present this script's guess as the
 * company's own expectation.
 *
 * Fill it in when the business states it — one entry per stage, index 0 always
 * null since there is no transition into the first stage:
 *
 *   self_serve: [null, 0.72, 0.80, 0.70]
 *
 * Until then the funnel renders levels and actual conversion, and simply does
 * not mark a worst step. lib/context/adapt.ts handles the null case.
 */
const EXPECTED_RATES = null;

/* ── The two decision scopes ─────────────────────────────────────────────
   Every metric and dimension named below is verified to exist in
   workspaces/ws_b2b_new/semantic. Dimensions are declared with empty member
   lists; finalize fills them from the warehouse. */

const ACTIVATION = {
  space_name: "activation",
  persona: "Priya & the CS team",
  cadences: ["weekly"],
  ...WINDOW,
  goal_metric: { name: "activation_rate", unit: "pct" },
  driver_metrics: [
    { name: "total_activated_users", unit: "count", desired_direction: "up" },
    { name: "total_new_users", unit: "count" },
  ],
  input_lever_metrics: [
    { name: "self_serve_avg_step_conversion", lever: "onboarding" },
    { name: "sales_led_avg_step_conversion", lever: "implementation" },
  ],
  guardrail_metrics: [
    { name: "time_to_value_days", unit: "days" },
    { name: "cohort_variance_of_activation_rate", unit: "pct" },
  ],
  /* Two named funnels, which is the whole reason Activation is the workflow
     worth modelling here: Arka's funnel-by-motion draws exactly this — one
     track per motion, compared against each other. The stage order is the
     sequence verified live against fact_usage_event, not the one
     activities.yaml declares (see the comment in activation_metrics.yaml). */
  funnels: {
    self_serve: [
      { name: "Dashboard viewed", metric: "users_entered_step_dashboard_viewed" },
      { name: "Integration connected", metric: "users_entered_step_integration_connected" },
      { name: "Workflow created", metric: "users_entered_step_workflow_created" },
      { name: "Team member invited", metric: "users_entered_step_team_member_invited" },
    ],
    sales_led: [
      { name: "Kickoff call", metric: "users_entered_step_kickoff_call" },
      { name: "Workspace setup", metric: "users_entered_step_workspace_setup" },
      { name: "Data migration", metric: "users_entered_step_data_migration" },
      { name: "Admin permissions set", metric: "users_entered_step_admin_permissions_set" },
      { name: "Team rollout", metric: "users_entered_step_team_rollout" },
    ],
  },
  expected_rates: EXPECTED_RATES,
  /* `motion` is the primary slice because it is what separates the two funnels
     above — asking "which track is healthier" is asking to group by motion. */
  dimensions: { motion: [], segment: [], channel: [], lifecycle_state: [] },
  primary_dimension: "motion",
};

const REVENUE = {
  space_name: "revenue_engine",
  persona: "the CEO & the board",
  cadences: ["monthly"],
  ...WINDOW,
  goal_metric: { name: "mrr", unit: "usd" },
  /* The four movers Arka's movement bridge reconciles. Order is the order the
     bridge draws them in: what arrived, what grew, what shrank, what left. */
  driver_metrics: [
    { name: "new_mrr", unit: "usd", desired_direction: "up" },
    { name: "expanded_mrr", unit: "usd", desired_direction: "up" },
    { name: "contracted_mrr", unit: "usd", desired_direction: "down" },
    { name: "churned_mrr", unit: "usd", desired_direction: "down" },
  ],
  input_lever_metrics: [
    { name: "active_paid_seats", lever: "seats" },
    { name: "arpu", lever: "price" },
  ],
  guardrail_metrics: [
    { name: "nrr", unit: "pct" },
    { name: "grr", unit: "pct" },
    { name: "burn_multiple", unit: "ratio" },
  ],
  /* No funnel: revenue is a balance that movers change, not a sequence of
     stages people pass through. Declaring one would make the funnel atom
     answer a question this space does not ask. */
  funnels: {},
  dimensions: { segment: [], motion: [], plan_tier: [] },
  primary_dimension: "segment",
};

/* ── Runner ──────────────────────────────────────────────────────────────── */

async function api(method, path, body) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: body ? { "content-type": "application/json", accept: "application/json" } : { accept: "application/json" },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(180_000),
  });
  const text = await res.text();
  let parsed = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    /* non-JSON only ever comes back on a 5xx */
  }
  if (!res.ok) {
    const detail = parsed?.detail;
    const message =
      typeof detail === "object" && detail
        ? `${detail.error_code ?? res.status} in ${detail.stage ?? "?"}: ${detail.message ?? ""}`
        : (text.slice(0, 400) || res.status);
    throw new Error(`${method} ${path} — ${message}`);
  }
  return parsed;
}

if (dry) {
  console.log("--dry: nothing written\n");
  console.log("workspace:", JSON.stringify({ ...WORKSPACE, clickhouse: { ...CLICKHOUSE, password: "***" } }, null, 2));
  for (const dcg of [ACTIVATION, REVENUE]) {
    console.log(`\n${dcg.space_name}:`, JSON.stringify(dcg, null, 2));
  }
  process.exit(0);
}

/* Reuse a workspace already pointing at the same semantic folder rather than
   creating a second one — two workspaces over one model is how you end up with
   half the graphs on each. */
const existing = await api("GET", "/workspace");
let workspace = existing.find((w) => w.semantic_yaml_path === WORKSPACE.semantic_yaml_path);

if (workspace) {
  console.log(`reusing workspace ${workspace.workspace_id} (${workspace.name})`);
} else {
  workspace = await api("POST", "/workspace", { ...WORKSPACE, clickhouse: CLICKHOUSE });
  console.log(`created workspace ${workspace.workspace_id} (${workspace.name})`);
}

const graphs = await api("GET", `/context-graphs?workspace_id=${workspace.workspace_id}&include_testing=true`);

for (const dcg of [ACTIVATION, REVENUE]) {
  const already = graphs.find((g) => g.dcg_config?.space_name === dcg.space_name);
  if (already) {
    console.log(`  ${dcg.space_name}: already exists (${already.context_graph_id}, ${already.status}) — skipped`);
    continue;
  }

  try {
    const created = await api("POST", "/context-graphs", { workspace_id: workspace.workspace_id, dcg });
    /* Creation lands in `testing`; only a finalized graph can be read by
       GET /context-graphs/{id}, run by a skill, or addressed by funnel name. */
    await api("POST", `/context-graphs/${created.context_graph_id}/finalize`);
    console.log(`  ${dcg.space_name}: created and finalized (${created.context_graph_id})`);
  } catch (error) {
    /* One space failing must not stop the other — they are independent
       decisions, and a revenue model that will not compute is no reason to
       leave activation unmodelled. */
    console.error(`  ${dcg.space_name}: FAILED — ${error.message}`);
  }
}

console.log(`\nSet CONTEXT_WORKSPACE_ID=${workspace.workspace_id} in .env.local`);
