#!/usr/bin/env node

const API = (process.env.CONTEXT_API_URL ?? process.env.CONTEXT_MCP_URL ?? "https://ci.dataactions.ai").replace(/\/+$/, "");
const dry = process.argv.includes("--dry");

const slugOf = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");


const CLICKHOUSE = {
  host: (process.env.CLICKHOUSE_URL ?? "").replace(/^https?:\/\//, "").split(":")[0],
  port: Number((process.env.CLICKHOUSE_URL ?? "").split(":")[2] ?? 8123),
  user: process.env.CLICKHOUSE_USER ?? "default",
  password: process.env.CLICKHOUSE_PASSWORD ?? "",
  database: process.env.CLICKHOUSE_DATABASE ?? "b2b_new",
  secure: false,
};

const WORKSPACE = { name: "arka_b2b_new", semantic_yaml_path: "ws_b2b_new/semantic" };


const WINDOW = { fromtime: "2025-06-01", totime: "2025-06-30" };


const EXPECTED_RATES = null;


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

  dimensions: { motion: [], segment: [], channel: [], lifecycle_state: [] },
  primary_dimension: "motion",
};

// The revenue plan line.
//
// Derived from the data, not handed down: the trailing 12 months of ARR carry no
// trend at all — OLS slope t = 0.36, R² = 0.013, and dropping the January
// outlier (1.25M, ~2.6x the median) does not change that (t = 0.40). So there is
// no growth curve to plan against, and any target implying one would be invented.
//
// What the series does support is a level. Central tendency, outlier-resistant:
//   12-month median            474,569
//   12-month mean ex-January   497,463
// ARR_PLAN rounds the trimmed mean to a round number, sitting just above the
// median. Five of the last twelve months clear it, so it is a real line rather
// than a formality. Revisit it the moment a trend actually emerges, or the
// moment Finance hands over a real plan — this stands in for one, it is not one.
const ARR_PLAN = 500_000;
// Same plan line expressed monthly, because this graph's goal_metric is mrr
// while the deployed one is arr. Derived, never a second number to keep in sync.
const MRR_PLAN = Math.round((ARR_PLAN / 12) * 100) / 100;

const REVENUE = {
  space_name: "revenue_engine",
  persona: "the CEO & the board",
  cadences: ["monthly"],
  ...WINDOW,
  goal_metric: { name: "mrr", unit: "usd", target: MRR_PLAN },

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

  funnels: {},
  dimensions: { segment: [], motion: [], plan_tier: [] },
  primary_dimension: "segment",
};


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
  // Live graphs carry their declaration in context_data and have no dcg_config,
  // so matching only on dcg_config would miss every existing graph and duplicate it.
  const nameOf = (g) => g.dcg_config?.space_name ?? g.context_data?.space_name ?? "";
  const already = graphs.find((g) => slugOf(nameOf(g)) === slugOf(dcg.space_name));
  if (already) {
    console.log(`  ${dcg.space_name}: already exists (${already.context_graph_id}, ${already.status}) — skipped`);
    continue;
  }

  try {
    const created = await api("POST", "/context-graphs", { workspace_id: workspace.workspace_id, dcg });

    await api("POST", `/context-graphs/${created.context_graph_id}/finalize`);
    console.log(`  ${dcg.space_name}: created and finalized (${created.context_graph_id})`);
  } catch (error) {

    console.error(`  ${dcg.space_name}: FAILED — ${error.message}`);
  }
}

console.log(`\nSet CONTEXT_WORKSPACE_ID=${workspace.workspace_id} in .env.local`);
