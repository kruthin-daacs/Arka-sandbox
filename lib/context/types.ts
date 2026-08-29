


export interface Workspace {
  workspace_id: string;
  name: string;
  clickhouse_host: string;
  clickhouse_port?: number;
  clickhouse_database: string;
  semantic_yaml_path: string;
  created_at: string;
}

export interface EntityField {
  name: string;
  is_time?: boolean;
}

export interface Entity {
  name: string;
  source: string;
  primary_key: string[];
  fields: EntityField[];
}

export interface ActivityWrite {
  dataset: string;
  field?: string | string[] | null;
  op: string;
}

export interface Activity {
  name: string;
  space?: string | null;
  writes: ActivityWrite | ActivityWrite[];
}

export interface Metric {
  name: string;
  type: string;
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


export interface GoalMetric {
  name: string;
  unit?: string | null;
  target?: number | null;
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
  target?: number | null;
  // Added backend-side 2026-08-27. Without it a threshold alone cannot yield a
  // breach verdict, since which side of it counts as a breach is undeclared.
  desired_direction?: string | null;
}

export interface InputLeverMetric {
  name: string;
  lever?: string | null;
  value?: number | null;
}

export interface FunnelStage {
  name: string;
  metric: string;
  value?: number | null;
  rate?: number | null;
  expected_rate?: number | null;
}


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
  dimensions?: Record<string, string[]>;
  primary_dimension?: string | null;
  insights?: unknown[];
}


export type DcgContextData = DcgConfig;

export interface ContextGraph {
  context_graph_id: string;
  workspace_id: string;
  altitude_id?: string | null;
  dcg_config: DcgConfig;
  context_data?: DcgContextData | null;
  status: string;
  created_at: string;
  updated_at: string;
}

export interface DecisionSummary {
  context_graph_id: string;
  altitude_id?: string | null;
  name: string | null;
  goal_metric: string | null;
  cadences: string[] | null;
  dimensions: string[];
  driver_metrics: string[];
}

export interface Altitude {
  altitude_id: string;
  workspace_id?: string;
  name: string;
  description?: string | null;
  level_order: number;
}

export interface AltitudeWorkflow {
  context_graph_id: string;
  altitude_id: string;
  status: string;
  name: string | null;
  owner?: string | null;
  cadences?: string[] | null;
}


export interface AtomicInsight {
  atomic_insight_id: string;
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
  data?: Record<string, unknown> | null;
}


export type Tier = "surface" | "deepening";


export type Reading = "h1" | "h2" | "h3" | "by_dimension" | "stalled";

export type StepStatus = "ok" | "not_implemented" | "unavailable" | "error";

export interface SkillSummary {
  skill_name: string;
  name: string | null;
  cadence: string | null;
  persona: string | null;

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
