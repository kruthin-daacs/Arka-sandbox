/**
 * The one place this app talks to the intelligence layer.
 *
 * It targets the REST mirror in `context_intelligence_mcp` (`main.py`, default
 * port 8083) rather than context_intelligence's own API on 8090. That is the
 * point of the boundary: the mirror exposes the same 16-tool surface an agent
 * gets over MCP, so the screens and any future agent read the business through
 * one contract instead of two that drift. The MCP protocol transport (8011)
 * serves the identical tools; a Next route handler wants plain HTTP, so it uses
 * the mirror the repo ships for exactly that ("or anything else that wants
 * plain HTTP instead of the MCP protocol").
 *
 * Server-only. The mirror has no auth of its own and the backend behind it has
 * none at all, so its URL must never reach a client bundle — hence unprefixed
 * env vars and the guard in `call()`.
 *
 * NOTHING HERE THROWS. compose.ts reads a failure as "this section has nothing
 * to show, and here is why" — which has to be a decision made on a returned
 * reason, not a side effect of an exception escaping a promise. Every function returns `T | ApiFailure`; narrow
 * with `isFailure()` before use.
 */
import type {
  AtomicInsight,
  AtomicInsightResult,
  ContextGraph,
  DecisionSummary,
  InProgressResult,
  Metric,
  Skill,
  SkillRun,
  SkillSummary,
} from "./types.ts";

const BASE = (process.env.CONTEXT_MCP_URL ?? "").replace(/\/+$/, "");

/**
 * The mirror takes `workspace_id` as an optional query param on nearly every
 * route and falls back to its own WORKSPACE_ID. Arka is single-tenant, so it is
 * configured once here and sent explicitly — relying on the mirror's default
 * means the app's idea of which workspace it is reading lives in another repo's
 * .env, which is how you end up debugging the wrong warehouse.
 */
const WORKSPACE = process.env.CONTEXT_WORKSPACE_ID ?? "";

/** Metadata reads answer in well under a second. */
const TIMEOUT_MS = Number(process.env.CONTEXT_MCP_TIMEOUT_MS ?? 30_000);

/**
 * A skill runs every one of its steps and each step is a warehouse query, so a
 * six-step skill is measured in seconds. It cannot share the metadata timeout.
 */
const RUN_TIMEOUT_MS = Number(process.env.CONTEXT_SKILL_TIMEOUT_MS ?? 120_000);

export interface ApiFailure {
  error: string;
  hint?: string;
  /**
   * True when the service answered but could not compute — almost always the
   * warehouse being unreachable from the service. Worth distinguishing from a
   * transport failure: "the warehouse is down" and "the service is down" have
   * different fixes, and the note the UI prints should say which it is.
   */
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

/**
 * The stack reports failure three different ways, and the difference decides
 * whether this app should degrade or surface a bug.
 *
 * FastAPI rejects a malformed request with 422 and a `detail` ARRAY of
 * {loc, msg} — that is a bug in this client and should read as one.
 *
 * context_intelligence's compute routes fail with a `detail` OBJECT carrying
 * {stage, error_code, message} — the warehouse being unreachable or a query
 * failing, an environment condition to degrade around.
 *
 * The mirror wraps anything its backend client raises in a 500 whose `detail`
 * is the STRING of the underlying exception, so the object shape above arrives
 * flattened into prose. It is still a compute failure and is matched as one.
 */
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
    /**
     * The mirror wraps the backend's 400 in a 500 whose text is the httpx
     * exception — "Client error '400 Bad Request' for url ... For more
     * information check: https://developer.mozilla.org/..." — which names the
     * status and an MDN page and NOTHING about the actual complaint. The
     * backend's own `{stage, error_code, message}` is sometimes carried along in
     * that string; when it is, it is the only useful part, so it is lifted out
     * and the httpx boilerplate dropped.
     */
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
      /* No code survived the wrap, so the text is the only signal left. A bare
         400 from a compute route is a rejected REQUEST, not a broken warehouse —
         saying otherwise sends the reader to look at ClickHouse. */
      compute: /INSIGHT_COMPUTE_FAILED|ClickHouse|timed out|Max retries/i.test(detail),
      hint: /'400 Bad Request'/.test(detail)
        ? "The service rejected the request itself. The mirror hides its reason; POST the same body straight to CONTEXT_API_URL to read it — a missing `dimension` on a breakdown atom and a non-YYYY-MM-DD date are the two common ones."
        : undefined,
    };
  }

  return { error: `the MCP mirror returned HTTP ${status} for ${path}` };
}

/**
 * Transport failures are retried once; HTTP failures are not.
 *
 * A 4xx/5xx is the service answering, and repeating a request it already
 * rejected just doubles the latency before the same error comes back. A
 * connection-level failure is different: the cost of not retrying is that a
 * two-second blip silently downgrades every screen to recorded figures until
 * something re-triggers a fetch.
 */
const RETRIES = Number(process.env.CONTEXT_MCP_RETRIES ?? 1);
const RETRY_DELAY_MS = 400;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function call<T>(
  method: "GET" | "POST",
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
    // Left null deliberately: a non-JSON body is only ever seen on a 5xx, and
    // describeError already has a branch for that.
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

/* ── Context: the decision scopes ──────────────────────────────────────── */

/**
 * Every context graph in the workspace, flattened by the mirror to id, space
 * name, goal, cadences, dimensions and driver names. Enough to decide which
 * graph a workflow reads without pulling all four graphs in full.
 */
export const listDecisions = (ws: string = WORKSPACE) =>
  call<DecisionSummary[]>("GET", `/context/decisions${query({ workspace_id: ws })}`);

/** One decision scope in full, including the computed `context_data`. */
export const getDecision = (contextGraphId: string) =>
  call<ContextGraph>("GET", `/context/decisions/${seg(contextGraphId)}`);

/* ── Metrics: the semantic model ───────────────────────────────────────── */

export const listMetrics = (ws: string = WORKSPACE) =>
  call<Metric[]>("GET", `/metrics${query({ workspace_id: ws })}`);

/** Which dimensions a metric can legally be sliced by. */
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

/**
 * The members a dimension can take — what a slice chip offers.
 *
 * Answers a bare JSON array (`["SMB","Enterprise","Mid-market"]`). This was
 * declared as `Record<string, unknown>` while nothing called it; corrected once
 * /api/catalog started reading it.
 */
export const dimensionValues = (dimension: string, ws: string = WORKSPACE) =>
  call<string[]>(
    "GET",
    `/dimensions/${seg(dimension)}/values${query({ workspace_id: ws })}`,
  );

export interface MetricQuery {
  insight_type: string;
  from_time: string;
  to_time: string;
  metric?: string;
  metrics?: string[];
  timegrain?: string;
  dimensions?: string[];
  expected_rates?: (number | null)[];
}

/**
 * Run one insight through the mirror's generic dispatch.
 *
 * Note the mirror builds the nested payload itself and picks the field by
 * insight_type — `metrics` for correlation/table/funnel/metric_decomposition,
 * `metric_name` for everything else. Send the flat shape and let it decide;
 * duplicating that branch here is how the two get out of step.
 */
export const runInsight = (q: MetricQuery, ws: string = WORKSPACE) =>
  call<Record<string, unknown>>("POST", `/metrics/query${query({ workspace_id: ws })}`, {
    body: { timegrain: "month", ...q },
    timeout: RUN_TIMEOUT_MS,
  });

/* ── Atomic insights: the A1–I3 catalogue ──────────────────────────────── */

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
}

/**
 * Compute one atom.
 *
 * A cataloged-but-unimplemented atom answers 200 with {status: "in_progress"},
 * not an error — narrow with `isInProgress()` before reading `data`.
 *
 * KNOWN GAP IN THE MIRROR: its AtomicInsightQueryRequest has no
 * `context_graph_id` / `funnel_name` fields, so the backend's "point at a named
 * funnel on a finalized graph" shortcut is unreachable through this transport.
 * Pass the ordered stage metrics explicitly instead — `funnelMetrics()` in
 * graph.ts reads them off the graph, which is the same resolution the backend
 * would have done.
 */
export const queryAtom = (atomId: string, q: AtomQuery, ws: string = WORKSPACE) =>
  call<AtomicInsightResult | InProgressResult>(
    "POST",
    `/atomic-insights/${seg(atomId)}/query${query({ workspace_id: ws })}`,
    { body: { timegrain: "month", ...q }, timeout: RUN_TIMEOUT_MS },
  );

/** Same as queryAtom, but persists the result as a retrievable instance. */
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

/* ── Skills: the declared modes ────────────────────────────────────────── */

export const listSkills = () => call<SkillSummary[]>("GET", "/skills");

export const getSkill = (name: string) => call<Skill>("GET", `/skills/${seg(name)}`);

/**
 * Run a whole skill against one context graph.
 *
 * `context_graph_id` is a QUERY param on this route, not a body field — the
 * mirror declares it as a bare function argument beside the path param. Sending
 * it as a body gets a 422 naming `query.context_graph_id`.
 *
 * Only a FINALIZED graph is eligible; a still-testing one 404s.
 */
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
