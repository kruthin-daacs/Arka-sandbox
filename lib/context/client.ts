
import type {
  Altitude,
  AltitudeWorkflow,
  Activity,
  ActivityWrite,
  AtomicInsight,
  AtomicInsightResult,
  ContextGraph,
  DcgConfig,
  DecisionSummary,
  Entity,
  EntityField,
  InProgressResult,
  Metric,
  Skill,
  SkillRun,
  SkillSummary,
  Workspace,
} from "./types.ts";
import { currentTraceContext, generatedSqlFrom, recordQueryTrace } from "../agents/observability.ts";

export const DEFAULT_CONTEXT_URL = "https://ci.dataactions.ai";

const BASE = (process.env.CONTEXT_MCP_URL ?? DEFAULT_CONTEXT_URL).replace(/\/+$/, "");


const WORKSPACE = process.env.CONTEXT_WORKSPACE_ID ?? "";

const TIMEOUT_MS = Number(process.env.CONTEXT_MCP_TIMEOUT_MS ?? 30_000);


const RUN_TIMEOUT_MS = Number(process.env.CONTEXT_SKILL_TIMEOUT_MS ?? 120_000);

export interface ApiFailure {
  error: string;
  hint?: string;

  compute?: boolean;
}

export function isFailure(value: unknown): value is ApiFailure {
  return typeof value === "object" && value !== null && "error" in value;
}

export function contextConfigured(): boolean {
  return Boolean(BASE && WORKSPACE);
}

export function workspaceId(): string {
  return WORKSPACE;
}

const NOT_CONFIGURED: ApiFailure = {
  error: "the Context Intelligence backend is not configured",
  hint:
    "Set CONTEXT_WORKSPACE_ID in .env.local. CONTEXT_MCP_URL defaults to the deployed " +
    "backend at https://ci.dataactions.ai. Without a workspace, " +
    "Arka has no source at all and every screen renders empty.",
};


function describeError(status: number, body: unknown, path: string): ApiFailure {
  const detail = (body as { detail?: unknown } | null)?.detail;

  if (Array.isArray(detail)) {
    const fields = detail
      .map((d: { loc?: unknown[]; msg?: string }) => `${(d.loc ?? []).join(".")}: ${d.msg ?? ""}`)
      .join("; ");
    return {
      error: `the Intelligence backend rejected the request to ${path} (${status}): ${fields}`,
      hint: "This is a malformed request from lib/context/client.ts, not a service outage.",
    };
  }

  if (detail && typeof detail === "object") {
    const { stage, error_code: code, message } = detail as Record<string, string>;
    return {
      error: `${path} failed (${code ?? status}${stage ? ` in ${stage}` : ""}): ${message ?? "no message"}`,
      compute: code === "INSIGHT_COMPUTE_FAILED" || stage === "compute",
      hint:
        code === "INSIGHT_COMPUTE_FAILED"
          ? "The service reached its warehouse and the query failed — usually the ClickHouse host being unreachable from the service, not from here. Metadata routes and finalized context graphs still answer."
          : undefined,
    };
  }

  if (typeof detail === "string") {

    const lifted = /"?(?:error_code|errorCode)"?\s*[:=]\s*"?([A-Z_]{4,})"?/.exec(detail);
    const message = /"?message"?\s*[:=]\s*"([^"]+)"/.exec(detail);
    if (lifted) {
      return {
        error: `${path} failed (${lifted[1]}): ${message?.[1] ?? detail}`,
        compute: lifted[1] === "INSIGHT_COMPUTE_FAILED",
      };
    }

    return {
      error: `${path} failed (${status}): ${detail.replace(/\s*For more information check:.*$/s, "").trim()}`,
      compute: /INSIGHT_COMPUTE_FAILED|ClickHouse|timed out|Max retries/i.test(detail),
      hint: /'400 Bad Request'/.test(detail)
        ? "The service rejected the request itself. POST the same body straight to CONTEXT_API_URL to read it — a missing `dimension` on a breakdown atom and a non-YYYY-MM-DD date are the two common ones."
        : undefined,
    };
  }

  return { error: `the Intelligence backend returned HTTP ${status} for ${path}` };
}

const RETRIES = Number(process.env.CONTEXT_MCP_RETRIES ?? 1);
const RETRY_DELAY_MS = 400;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function call<T>(
  method: "DELETE" | "GET" | "POST",
  path: string,
  options: { body?: unknown; timeout?: number; attempt?: number } = {},
): Promise<T | ApiFailure> {
  if (typeof window !== "undefined") {
    throw new Error("lib/context/client.ts is server-only and must not run in the browser");
  }
  if (!contextConfigured()) {
    await recordQueryTrace({
      method,
      path,
      generated_sql: null,
      latency_ms: 0,
      success: false,
      error_code: "MISSING_CONTEXT",
    });
    return NOT_CONFIGURED;
  }

  const { body, timeout = TIMEOUT_MS, attempt = 0 } = options;
  const url = `${BASE}${path}`;
  const startedAt = Date.now();
  const trace = currentTraceContext();
  const headers: Record<string, string> = body
    ? { accept: "application/json", "content-type": "application/json" }
    : { accept: "application/json" };
  if (trace?.trace_id) headers["x-trace-id"] = trace.trace_id;
  if (trace?.request_id) headers["x-request-id"] = trace.request_id;

  let response: Response;
  try {
    response = await fetch(url, {
      method,
      cache: "no-store",
      signal: AbortSignal.timeout(timeout),
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (error) {
    if (attempt < RETRIES) {
      await sleep(RETRY_DELAY_MS);
      return call<T>(method, path, { ...options, attempt: attempt + 1 });
    }
    const reason =
      (error as Error).name === "TimeoutError"
        ? `no response within ${timeout}ms`
        : (error as Error).message;
    await recordQueryTrace({
      method,
      path,
      generated_sql: null,
      latency_ms: Date.now() - startedAt,
      success: false,
      error_code: (error as Error).name === "TimeoutError" ? "QUERY_TIMEOUT" : "QUERY_FAILED",
    });
    return {
      error: `could not reach the Intelligence backend at ${url}: ${reason}`,
      hint: `Check https://ci.dataactions.ai/docs#/ or override CONTEXT_MCP_URL for a local backend.`,
    };
  }

  const text = await response.text();
  let parsed: unknown = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
  }

  const generated = generatedSqlFrom(parsed);
  if (!response.ok) {
    const failure = describeError(response.status, parsed, path);
    await recordQueryTrace({
      method,
      path,
      generated_sql: generated[0] ?? null,
      latency_ms: Date.now() - startedAt,
      success: false,
      error_code: failure.compute ? "INSIGHT_COMPUTE_FAILED" : `HTTP_${response.status}`,
    });
    return failure;
  }
  await recordQueryTrace({
    method,
    path,
    generated_sql: generated[0] ?? null,
    latency_ms: Date.now() - startedAt,
    success: true,
    error_code: null,
  });
  return parsed as T;
}

const query = (params: Record<string, string | boolean | undefined>): string => {
  const search = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== "") search.set(k, String(v));
  }
  const encoded = search.toString();
  return encoded ? `?${encoded}` : "";
};

const seg = encodeURIComponent;


// The deployed Context Intelligence backend (title "Context Intelligence 0.1.0")
// addresses the workspace as a PATH SEGMENT on singular-noun resources, and takes
// workspace_id in the BODY of every POST. The earlier REST mirror used plural
// nouns with ?workspace_id= throughout. Only the paths and bodies below changed —
// every exported signature is identical, so no caller was touched.

const bodyWith = (ws: string, body: Record<string, unknown>) => ({ workspace_id: ws, ...body });

// The live graph carries its declaration inside context_data and has no
// dcg_config at all. Fifteen call sites read graph.dcg_config, so normalise here
// rather than at each of them. `persona` is named `owner` on the wire.
function adoptGraph(raw: unknown): ContextGraph {
  const g = raw as ContextGraph & { context_data?: Record<string, unknown> | null };
  if (g?.dcg_config) return g;
  const data = (g?.context_data ?? {}) as Record<string, unknown>;
  return {
    ...g,
    dcg_config: { persona: (data.owner as string | null) ?? null, ...data } as DcgConfig,
  };
}

const nameOf = (m: unknown): string | null =>
  typeof m === "string" ? m : ((m as { name?: string } | null)?.name ?? null);

// /context-graphs returns whole graphs; DecisionSummary is the flattened row the
// mirror used to serve, so project it here.
function summarise(raw: unknown): DecisionSummary {
  const g = raw as ContextGraph & { context_data?: Record<string, unknown> | null };
  const data = (g?.context_data ?? {}) as Record<string, unknown>;
  return {
    context_graph_id: g.context_graph_id,
    altitude_id: g.altitude_id ?? null,
    name: (data.space_name as string | null) ?? null,
    goal_metric: nameOf(data.goal_metric),
    cadences: (data.cadences as string[] | null) ?? null,
    dimensions: Object.keys((data.dimensions as Record<string, string[]>) ?? {}),
    driver_metrics: ((data.driver_metrics as unknown[]) ?? [])
      .map(nameOf)
      .filter((n): n is string => Boolean(n)),
  };
}

export const listDecisions = async (ws: string = WORKSPACE) => {
  const graphs = await call<unknown[]>("GET", `/context-graphs${query({ workspace_id: ws })}`);
  return isFailure(graphs) ? graphs : (graphs as unknown[]).map(summarise);
};

export const getDecision = async (contextGraphId: string) => {
  const graph = await call<ContextGraph>("GET", `/context-graphs/${seg(contextGraphId)}`);
  return isFailure(graph) ? graph : adoptGraph(graph);
};

export const listAltitudes = (ws: string = WORKSPACE) =>
  call<Altitude[]>("GET", `/altitudes${query({ workspace_id: ws })}`);

export const listAltitudeWorkflows = (altitudeId: string, includeTesting = false) =>
  call<AltitudeWorkflow[]>(
    "GET",
    `/altitudes/${seg(altitudeId)}/workflows${query({ include_testing: includeTesting })}`,
  );

export const listWorkspaces = () => call<Workspace[]>("GET", "/workspace");

export const getWorkspace = (ws: string = WORKSPACE) =>
  call<Workspace>("GET", `/workspace/${seg(ws)}`);


export const listMetrics = (ws: string = WORKSPACE) =>
  call<Metric[]>("GET", `/metric/${seg(ws)}`);

export const getMetricDefinition = (name: string, ws: string = WORKSPACE) =>
  call<Metric>("GET", `/metric/${seg(ws)}/${seg(name)}`);

export type CreateMetricInput = Omit<Metric, "filters" | "group_by"> & {
  scope: string;
  name: string;
  type: string;
  joins?: string[];
  filters?: string[];
  group_by?: string[];
};

export const createMetric = (metric: CreateMetricInput, ws: string = WORKSPACE) =>
  call<Metric>("POST", "/metric", { body: bodyWith(ws, metric as Record<string, unknown>) });

export const deleteMetric = (name: string, ws: string = WORKSPACE) =>
  call<{ deleted: true }>("DELETE", `/metric/${seg(ws)}/${seg(name)}`);

export const metricDimensions = (metric: string, ws: string = WORKSPACE) =>
  call<Record<string, unknown>>("POST", "/data-metric-dimensions", {
    body: { workspace_id: ws, metric_list: [metric] },
  });

export const metricGrains = (metric: string, ws: string = WORKSPACE) =>
  call<Record<string, unknown>>("POST", "/data-metric-grain", {
    body: { workspace_id: ws, metric_list: [metric] },
  });


export const dimensionValues = (dimension: string, ws: string = WORKSPACE) =>
  call<string[]>("GET", `/data-dimensions-values${query({ workspace_id: ws, dimension })}`);

export const listEntities = (ws: string = WORKSPACE) =>
  call<Entity[]>("GET", `/entity/${seg(ws)}`);

export const getEntity = (name: string, ws: string = WORKSPACE) =>
  call<Entity>("GET", `/entity/${seg(ws)}/${seg(name)}`);

export interface CreateEntityInput {
  name: string;
  source: string;
  primary_key: string[];
  fields: EntityField[];
}

export const createEntity = (entity: CreateEntityInput, ws: string = WORKSPACE) =>
  call<Entity>("POST", "/entity", { body: bodyWith(ws, entity as unknown as Record<string, unknown>) });

export const deleteEntity = (name: string, ws: string = WORKSPACE) =>
  call<{ deleted: true }>("DELETE", `/entity/${seg(ws)}/${seg(name)}`);

export const listActivities = (ws: string = WORKSPACE) =>
  call<Record<string, Activity[]>>("GET", `/activity/${seg(ws)}`);

export const getActivity = (name: string, ws: string = WORKSPACE) =>
  call<Activity>("GET", `/activity/${seg(ws)}/${seg(name)}`);

export interface CreateActivityInput {
  space: string;
  name: string;
  writes: ActivityWrite | ActivityWrite[];
}

export const createActivity = (activity: CreateActivityInput, ws: string = WORKSPACE) =>
  call<Activity>("POST", "/activity", {
    body: bodyWith(ws, activity as unknown as Record<string, unknown>),
  });

export const deleteActivity = (name: string, ws: string = WORKSPACE) =>
  call<{ deleted: true }>("DELETE", `/activity/${seg(ws)}/${seg(name)}`);

export interface MetricQuery {
  insight_type: string;
  from_time: string;
  to_time: string;
  metric?: string;
  metrics?: string[];
  timegrain?: string;
  dimension?: string;
  dimensions?: string[];
  expected_rates?: (number | null)[];
  context_graph_id?: string;
  funnel_name?: string;
}


// There is no /metrics/query on the deployed backend. /MetricPreview is the
// nearest route but drops expected_rates, context_graph_id and funnel_name, so it
// cannot serve funnel questions at all. The atomic-insight query route carries
// exactly this field set, and insight_type is the same vocabulary the catalogue
// publishes — so resolve the shape to an atom and ask that.
export const runInsight = async (q: MetricQuery, ws: string = WORKSPACE) => {
  const { resolveAtomId } = await import("./atoms.ts");
  const atomId = await resolveAtomId(q.insight_type);
  if (!atomId) {
    return {
      error: `no atomic insight answers the "${q.insight_type}" shape`,
      hint: "Call listAtomicInsights() for the shapes this backend implements.",
    } satisfies ApiFailure;
  }
  const { from_time, to_time, metric, dimension, dimensions, ...rest } = q;
  delete (rest as { insight_type?: string }).insight_type;
  // Breakdown atoms (contributor, ranking, the decompositions) validate on the
  // SINGULAR `dimension` and reject a one-element `dimensions` with
  // MISSING_DIMENSION, so carry a lone slice across to the field they read.
  const slice = dimension ?? (dimensions?.length === 1 ? dimensions[0] : undefined);
  return queryAtom(
    atomId,
    {
      ...rest,
      ...(dimensions?.length ? { dimensions } : {}),
      ...(slice ? { dimension: slice } : {}),
      fromtime: from_time,
      totime: to_time,
      metric_name: metric,
    },
    ws,
  ) as Promise<Record<string, unknown> | ApiFailure>;
};


export const listAtomicInsights = () => call<AtomicInsight[]>("GET", "/atomic-insights");

export const getAtomicInsight = (id: string) =>
  call<AtomicInsight>("GET", `/atomic-insights/${seg(id)}`);

export interface AtomQuery {
  fromtime: string;
  totime: string;
  metric_name?: string;
  timegrain?: string;
  dimension?: string;
  metrics?: string[];
  expected_rates?: (number | null)[];
  context_graph_id?: string;
  funnel_name?: string;
}


export const queryAtom = (atomId: string, q: AtomQuery, ws: string = WORKSPACE) =>
  call<AtomicInsightResult | InProgressResult>(
    "POST",
    `/atomic-insights/${seg(atomId)}/query`,
    { body: bodyWith(ws, { timegrain: "month", ...q }), timeout: RUN_TIMEOUT_MS },
  );

export const materializeAtom = (atomId: string, q: AtomQuery, ws: string = WORKSPACE) =>
  call<AtomicInsightResult | InProgressResult>(
    "POST",
    `/atomic-insights/${seg(atomId)}/materialize`,
    { body: bodyWith(ws, { timegrain: "month", ...q }), timeout: RUN_TIMEOUT_MS },
  );

export const listAtomInstances = (atomId?: string, ws: string = WORKSPACE) =>
  call<unknown[]>(
    "GET",
    `/atomic-insight-instances${query({ workspace_id: ws, atomic_insight_id: atomId })}`,
  );

export const getAtomInstance = (instanceId: string) =>
  call<unknown>("GET", `/atomic-insight-instances/${seg(instanceId)}`);

export const deleteAtomInstance = (instanceId: string) =>
  call<{ deleted: true }>("DELETE", `/atomic-insight-instances/${seg(instanceId)}`);


export const listSkills = () => call<SkillSummary[]>("GET", "/skills");

export const getSkill = (name: string) => call<Skill>("GET", `/skills/${seg(name)}`);


export const runSkill = (
  name: string,
  contextGraphId: string,
  window: { fromtime?: string; totime?: string } = {},
) =>
  call<SkillRun>(
    "POST",
    `/skills/${seg(name)}/run${query({
      context_graph_id: contextGraphId,
      fromtime: window.fromtime,
      totime: window.totime,
    })}`,
    { timeout: RUN_TIMEOUT_MS },
  );
