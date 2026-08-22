
import type {
  Altitude,
  AltitudeWorkflow,
  Activity,
  ActivityWrite,
  AtomicInsight,
  AtomicInsightResult,
  ContextGraph,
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

const BASE = (process.env.CONTEXT_MCP_URL ?? "").replace(/\/+$/, "");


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
  error: "the Context Intelligence MCP is not configured",
  hint:
    "Set CONTEXT_MCP_URL and CONTEXT_WORKSPACE_ID in .env.local. Without them " +
    "Arka has no source at all and every screen renders empty.",
};


function describeError(status: number, body: unknown, path: string): ApiFailure {
  const detail = (body as { detail?: unknown } | null)?.detail;

  if (Array.isArray(detail)) {
    const fields = detail
      .map((d: { loc?: unknown[]; msg?: string }) => `${(d.loc ?? []).join(".")}: ${d.msg ?? ""}`)
      .join("; ");
    return {
      error: `the MCP mirror rejected the request to ${path} (${status}): ${fields}`,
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
        ? "The service rejected the request itself. The mirror hides its reason; POST the same body straight to CONTEXT_API_URL to read it — a missing `dimension` on a breakdown atom and a non-YYYY-MM-DD date are the two common ones."
        : undefined,
    };
  }

  return { error: `the MCP mirror returned HTTP ${status} for ${path}` };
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
  if (!contextConfigured()) return NOT_CONFIGURED;

  const { body, timeout = TIMEOUT_MS, attempt = 0 } = options;
  const url = `${BASE}${path}`;

  let response: Response;
  try {
    response = await fetch(url, {
      method,
      cache: "no-store",
      signal: AbortSignal.timeout(timeout),
      headers: body
        ? { accept: "application/json", "content-type": "application/json" }
        : { accept: "application/json" },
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
    return {
      error: `could not reach the MCP mirror at ${url}: ${reason}`,
      hint: `Start it with \`uvicorn main:app --port 8083\` in context_intelligence_mcp, and check context_intelligence itself is up on ${process.env.CONTEXT_API_URL ?? "http://localhost:8090"}.`,
    };
  }

  const text = await response.text();
  let parsed: unknown = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
  }

  if (!response.ok) return describeError(response.status, parsed, path);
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


export const listDecisions = (ws: string = WORKSPACE) =>
  call<DecisionSummary[]>("GET", `/context/decisions${query({ workspace_id: ws })}`);

export const getDecision = (contextGraphId: string) =>
  call<ContextGraph>("GET", `/context/decisions/${seg(contextGraphId)}`);

export const listAltitudes = (ws: string = WORKSPACE) =>
  call<Altitude[]>("GET", `/altitudes${query({ workspace_id: ws })}`);

export const listAltitudeWorkflows = (altitudeId: string, includeTesting = false) =>
  call<AltitudeWorkflow[]>(
    "GET",
    `/altitudes/${seg(altitudeId)}/workflows${query({ include_testing: includeTesting })}`,
  );

export const listWorkspaces = () => call<Workspace[]>("GET", "/workspaces");

export const getWorkspace = (ws: string = WORKSPACE) =>
  call<Workspace>("GET", `/workspaces/${seg(ws)}`);


export const listMetrics = (ws: string = WORKSPACE) =>
  call<Metric[]>("GET", `/metrics${query({ workspace_id: ws })}`);

export const getMetricDefinition = (name: string, ws: string = WORKSPACE) =>
  call<Metric>("GET", `/metrics/${seg(name)}/definition${query({ workspace_id: ws })}`);

export type CreateMetricInput = Omit<Metric, "filters" | "group_by"> & {
  scope: string;
  name: string;
  type: string;
  joins?: string[];
  filters?: string[];
  group_by?: string[];
};

export const createMetric = (metric: CreateMetricInput, ws: string = WORKSPACE) =>
  call<Metric>("POST", `/metrics${query({ workspace_id: ws })}`, { body: metric });

export const deleteMetric = (name: string, ws: string = WORKSPACE) =>
  call<{ deleted: true }>("DELETE", `/metrics/${seg(name)}${query({ workspace_id: ws })}`);

export const metricDimensions = (metric: string, ws: string = WORKSPACE) =>
  call<Record<string, unknown>>(
    "GET",
    `/metrics/${seg(metric)}/dimensions${query({ workspace_id: ws })}`,
  );

export const metricGrains = (metric: string, ws: string = WORKSPACE) =>
  call<Record<string, unknown>>(
    "GET",
    `/metrics/${seg(metric)}/grains${query({ workspace_id: ws })}`,
  );


export const dimensionValues = (dimension: string, ws: string = WORKSPACE) =>
  call<string[]>(
    "GET",
    `/dimensions/${seg(dimension)}/values${query({ workspace_id: ws })}`,
  );

export const listEntities = (ws: string = WORKSPACE) =>
  call<Entity[]>("GET", `/entities${query({ workspace_id: ws })}`);

export const getEntity = (name: string, ws: string = WORKSPACE) =>
  call<Entity>("GET", `/entities/${seg(name)}${query({ workspace_id: ws })}`);

export interface CreateEntityInput {
  name: string;
  source: string;
  primary_key: string[];
  fields: EntityField[];
}

export const createEntity = (entity: CreateEntityInput, ws: string = WORKSPACE) =>
  call<Entity>("POST", `/entities${query({ workspace_id: ws })}`, { body: entity });

export const deleteEntity = (name: string, ws: string = WORKSPACE) =>
  call<{ deleted: true }>("DELETE", `/entities/${seg(name)}${query({ workspace_id: ws })}`);

export const listActivities = (ws: string = WORKSPACE) =>
  call<Record<string, Activity[]>>("GET", `/activities${query({ workspace_id: ws })}`);

export const getActivity = (name: string, ws: string = WORKSPACE) =>
  call<Activity>("GET", `/activities/${seg(name)}${query({ workspace_id: ws })}`);

export interface CreateActivityInput {
  space: string;
  name: string;
  writes: ActivityWrite | ActivityWrite[];
}

export const createActivity = (activity: CreateActivityInput, ws: string = WORKSPACE) =>
  call<Activity>("POST", `/activities${query({ workspace_id: ws })}`, { body: activity });

export const deleteActivity = (name: string, ws: string = WORKSPACE) =>
  call<{ deleted: true }>("DELETE", `/activities/${seg(name)}${query({ workspace_id: ws })}`);

export interface MetricQuery {
  insight_type: string;
  from_time: string;
  to_time: string;
  metric?: string;
  metrics?: string[];
  timegrain?: string;
  dimensions?: string[];
  expected_rates?: (number | null)[];
  context_graph_id?: string;
  funnel_name?: string;
}


export const runInsight = (q: MetricQuery, ws: string = WORKSPACE) =>
  call<Record<string, unknown>>("POST", `/metrics/query${query({ workspace_id: ws })}`, {
    body: { timegrain: "month", ...q },
    timeout: RUN_TIMEOUT_MS,
  });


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
    `/atomic-insights/${seg(atomId)}/query${query({ workspace_id: ws })}`,
    { body: { timegrain: "month", ...q }, timeout: RUN_TIMEOUT_MS },
  );

export const materializeAtom = (atomId: string, q: AtomQuery, ws: string = WORKSPACE) =>
  call<AtomicInsightResult | InProgressResult>(
    "POST",
    `/atomic-insights/${seg(atomId)}/materialize${query({ workspace_id: ws })}`,
    { body: { timegrain: "month", ...q }, timeout: RUN_TIMEOUT_MS },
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
