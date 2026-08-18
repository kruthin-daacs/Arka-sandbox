/**
 * The shapes the Context Intelligence stack actually returns.
 *
 * TYPES ARE OBSERVED, NOT CONTRACTED. The MCP REST mirror declares request
 * models but almost every response is an untyped passthrough of whatever
 * context_intelligence sent it. Everything below was read off live payloads
 * from workspace ws_37054875cb91 (arka_b2b_new; graphs dcg_9d898c08951f for
 * revenue_engine and dcg_76344ab31e0a for activation). An earlier revision of
 * this note named ws_43206590b186 and two graph ids that no longer exist — the
 * backend was re-seeded since. That makes them a best current description rather than a
 * guarantee, which is why every field observed null is typed nullable and
 * nothing narrows a response beyond what was actually seen.
 *
 * THE ONE SHAPE THAT IS GENUINELY IN FLUX is the funnel. The running backend
 * carries a single `funnel: FunnelStage[]` with a positional
 * `expected_rates: number[]` beside it. The context_intelligence working tree
 * has since moved to NAMED funnels — `funnels: Record<string, FunnelStage[]>`
 * with `expected_rates: Record<string, number[]>` — because a space can run
 * more than one motion at once (self-serve and sales-led), which is exactly
 * what Arka's funnel-by-motion draws. Both are modelled here and `namedFunnels()`
 * in graph.ts normalises them, so this app works against the deployed backend
 * today and against a rebuilt one without a code change.
 */

/* ---------- workspace + semantics ---------- */

export interface Workspace {
  workspace_id: string;
  name: string;
  clickhouse_host: string;
  clickhouse_port: number;
  clickhouse_database: string;
  semantic_yaml_path: string;
  created_at: string;
}

export interface Metric {
  name: string;
  /** Observed: `simple` | `derived` | `variance`. */
  type: string;
  /** The space the metric belongs to — `acquisition`, `activation`, `revenue_engine`. */
  scope?: string | null;
  entity?: string | null;
  expression?: Record<string, unknown> | null;
  filters?: string[];
  formula?: string | null;
  time_field?: string | null;
  base_metric?: string | null;
  group_by?: string[];
  agg?: string | null;
}

/* ---------- context graph ---------- */

export interface GoalMetric {
  name: string;
  unit?: string | null;
  target?: number | null;
  /** Present only on context_data, not on dcg_config. */
  value?: number | null;
}

export interface DriverMetric {
  name: string;
  unit?: string | null;
  desired_direction?: string | null;
  value?: number | null;
}

export interface GuardrailMetric {
  name: string;
  unit?: string | null;
  value?: number | null;
}

export interface InputLeverMetric {
  name: string;
  lever?: string | null;
  value?: number | null;
}

export interface FunnelStage {
  name: string;
  metric: string;
  /** context_data only — the stage's computed level. */
  value?: number | null;
  /** Conversion from the previous stage. Null on the first stage, by definition. */
  rate?: number | null;
  expected_rate?: number | null;
}

/**
 * Both funnel shapes, deliberately widened rather than picked. See the header:
 * the deployed backend sends the singular pair, the working tree sends the
 * named pair. A graph will carry one or the other, never both.
 */
export interface FunnelCarrier {
  funnel?: FunnelStage[] | null;
  funnels?: Record<string, FunnelStage[]> | null;
  expected_rates?: (number | null)[] | Record<string, (number | null)[]> | null;
}

export interface DcgConfig extends FunnelCarrier {
  space_name?: string | null;
  persona?: string | null;
  cadences?: string[];
  fromtime?: string | null;
  totime?: string | null;
  filters?: Record<string, unknown>;
  goal_metric?: GoalMetric | null;
  driver_metrics?: DriverMetric[];
  input_lever_metrics?: InputLeverMetric[];
  guardrail_metrics?: GuardrailMetric[];
  /** Dimension name -> its members. Usually empty on config, filled on context_data. */
  dimensions?: Record<string, string[]>;
  primary_dimension?: string | null;
  insights?: unknown[];
}

/**
 * The same shape with figures filled in — what finalizing computes and persists.
 *
 * This matters more than it looks. Because these numbers are STORED on the
 * graph, they keep answering when the warehouse is unreachable, which every
 * compute route stops doing. Observed live on 2026-08-13 with ClickHouse timing
 * out: the graph still returned activation_rate 0.609 and a full five-stage
 * funnel. Build against this before reaching for a compute route.
 */
export type DcgContextData = DcgConfig;

export interface ContextGraph {
  context_graph_id: string;
  workspace_id: string;
  dcg_config: DcgConfig;
  /** Absent until the graph is finalized. */
  context_data?: DcgContextData | null;
  /** Observed: `finalized`, `testing`. */
  status: string;
  created_at: string;
  updated_at: string;
}

/** The mirror's own flattened summary from GET /context/decisions. */
export interface DecisionSummary {
  context_graph_id: string;
  name: string | null;
  goal_metric: string | null;
  cadences: string[] | null;
  dimensions: string[];
  driver_metrics: string[];
}

/* ---------- atomic insights ---------- */

/**
 * A catalogue entry, not an insight. 28 exist; the 18 with a non-empty
 * `insight_type` are implemented and the other 10 are declared-but-inert.
 * An empty `insight_type` is the only machine-readable signal of that, so
 * asking for one is a wasted round trip — `isImplemented()` guards it.
 */
export interface AtomicInsight {
  atomic_insight_id: string;
  /** A single letter A–I, grouping atoms by the question they answer. */
  category: string;
  name: string;
  description: string;
  insight_type: string[];
  cognitive_question: string;
  when_to_use: string;
}

export function isImplemented(atom: AtomicInsight): boolean {
  return Array.isArray(atom.insight_type) && atom.insight_type.length > 0;
}

/**
 * What the backend answers with when an atom is cataloged but has no
 * computation wired up. It is a 200, not an error — treating it as a failure
 * would make a documented, deliberate gap look like an outage.
 */
export interface InProgressResult {
  atomic_insight_id: string;
  status: "in_progress";
  message: string;
}

export function isInProgress(value: unknown): value is InProgressResult {
  return (
    typeof value === "object" &&
    value !== null &&
    (value as InProgressResult).status === "in_progress"
  );
}

export interface AtomicInsightResult {
  atomic_insight_id: string;
  insight_type: string;
  metric_name?: string | null;
  dimension?: string | null;
  timegrain?: string | null;
  fromtime?: string | null;
  totime?: string | null;
  /** Every atom's payload differs; the engine's own sentence lives inside it. */
  data?: Record<string, unknown> | null;
}

/* ---------- skills ---------- */

/** Surface answers on the operating screen; deepening answers in the panel. */
export type Tier = "surface" | "deepening";

/**
 * Which block of an atom's response to draw. Only ever set on funnel steps,
 * and it is presentational: one funnel response carries the h1/h2/h3 readings,
 * the per-member breakdown and the stalled census together. `by_dimension` is
 * the exception — it also changes the REQUEST, because the engine has to group
 * by the dimension to produce a per-member funnel at all.
 */
export type Reading = "h1" | "h2" | "h3" | "by_dimension" | "stalled";

export type StepStatus = "ok" | "not_implemented" | "unavailable" | "error";

export interface SkillSummary {
  skill_name: string;
  name: string | null;
  cadence: string | null;
  persona: string | null;
  /** Only one of these is set per skill: operate reads the funnel, review reads the map. */
  reads_the_funnel: string | null;
  reads_the_map: string | null;
  step_count: number;
}

export interface SkillStepDecl {
  question: string;
  tier: Tier;
  atom: string;
  reading?: Reading;
  target?: string;
  targets?: string[];
  dimension?: string;
  reason?: string;
}

export interface Skill extends SkillSummary {
  steps: SkillStepDecl[];
}

export interface SkillStepResult {
  step: number;
  tier: Tier | null;
  question: string | null;
  atom: string;
  reading?: Reading | null;
  target?: string | null;
  status: StepStatus;
  /** Set when status is `not_implemented` or `unavailable`. */
  reason?: string;
  resolved_payload?: Record<string, unknown>;
  metric_name?: string | null;
  dimension?: string | null;
  data?: Record<string, unknown> | null;
  error?: { stage?: string; error_code?: string; message?: string };
}

export interface SkillRun {
  skill_name: string;
  name: string | null;
  cadence: string | null;
  persona: string | null;
  reads_the_funnel: string | null;
  reads_the_map: string | null;
  context_graph_id: string;
  workspace_id: string;
  space_name: string | null;
  period: { timegrain: string; fromtime: string; totime: string };
  steps: SkillStepResult[];
}
