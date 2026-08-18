/**
 * Binding Arka's two workflows to the backend's decision scopes.
 *
 * Arka draws two walkable workflows — Revenue engine and Activation — and the
 * backend models a context graph per space. The join is by `space_name`, found
 * at runtime, not by an id written down here: graph ids are per-database
 * (`dcg_7bff8c835f95` today) and would be wrong the moment anyone re-seeds or
 * points at a second environment.
 *
 * Both sides of the join have alternates, and both are real rather than
 * defensive. The deployed workspace names its revenue space `revenue_engine`,
 * matching revenue_engine_metrics.yaml's own `scope:`; a graph authored by hand
 * against the same model could reasonably call it `revenue`. Either resolves.
 *
 * When a space genuinely has no graph — which is the case for Revenue on the
 * currently deployed workspace, whose image predates revenue_engine_metrics.yaml
 * — resolution returns a miss with the spaces it DID find, so the screen can say
 * which workflow is unmodelled rather than rendering an empty surface.
 */
import type { Workflow } from "../types.ts";
import { getDecision, isFailure, listDecisions, type ApiFailure } from "./client.ts";
import type { ContextGraph, DecisionSummary } from "./types.ts";

/**
 * Space names each workflow answers to, most specific first.
 *
 * Overridable per workflow so a differently-named space can be bound without a
 * deploy: ARKA_SPACE_REVENUE=growth_engine.
 */
const SPACE_ALIASES: Record<Workflow, string[]> = {
  revenue: envSpaces("ARKA_SPACE_REVENUE", ["revenue_engine", "revenue"]),
  activation: envSpaces("ARKA_SPACE_ACTIVATION", ["activation"]),
};

function envSpaces(key: string, fallback: string[]): string[] {
  const raw = process.env[key];
  if (!raw) return fallback;
  const parsed = raw
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return parsed.length ? parsed : fallback;
}

export interface WorkflowBinding {
  workflow: Workflow;
  contextGraphId: string;
  spaceName: string;
}

export interface WorkflowMiss {
  workflow: Workflow;
  /** Space names that DO have a graph — the useful half of "not found". */
  available: string[];
  reason: string;
}

export function isMiss(value: WorkflowBinding | WorkflowMiss): value is WorkflowMiss {
  return "reason" in value;
}

/**
 * Which graph each workflow reads, resolved in one listing call.
 *
 * One call, not one per workflow: the mirror's /context/decisions already
 * returns every graph's space name, so asking twice would be two round trips
 * for information the first answer contained.
 */
export async function resolveWorkflows(): Promise<
  { bindings: Record<Workflow, WorkflowBinding | WorkflowMiss> } | ApiFailure
> {
  const decisions = await listDecisions();
  if (isFailure(decisions)) return decisions;

  const bind = (workflow: Workflow): WorkflowBinding | WorkflowMiss => {
    const aliases = SPACE_ALIASES[workflow];
    for (const alias of aliases) {
      const hit = decisions.find(
        (d: DecisionSummary) => (d.name ?? "").toLowerCase() === alias,
      );
      if (hit) {
        return {
          workflow,
          contextGraphId: hit.context_graph_id,
          spaceName: hit.name ?? alias,
        };
      }
    }
    const available = decisions.map((d) => d.name).filter((n): n is string => Boolean(n));
    return {
      workflow,
      available,
      reason:
        `no context graph names a space matching ${aliases.join(" or ")}` +
        (available.length ? ` (the workspace has: ${available.join(", ")})` : " (the workspace has none)"),
    };
  };

  return { bindings: { revenue: bind("revenue"), activation: bind("activation") } };
}

/** One workflow's graph in full, or the reason there isn't one. */
export async function loadWorkflowGraph(
  workflow: Workflow,
): Promise<ContextGraph | ApiFailure | WorkflowMiss> {
  const resolved = await resolveWorkflows();
  if (isFailure(resolved)) return resolved;

  const binding = resolved.bindings[workflow];
  if (isMiss(binding)) return binding;

  return getDecision(binding.contextGraphId);
}
