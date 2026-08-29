
import type { Workflow } from "../types.ts";
import { getDecision, isFailure, listDecisions, type ApiFailure } from "./client.ts";
import { spaceSlug as slug } from "./graph.ts";
import type { ContextGraph, DecisionSummary } from "./types.ts";


const SPACE_ALIASES: Record<Workflow, string[]> = {
  revenue: envSpaces("ARKA_SPACE_REVENUE", ["revenue_engine", "revenue"]),
  activation: envSpaces("ARKA_SPACE_ACTIVATION", ["activation"]),
};

function envSpaces(key: string, fallback: string[]): string[] {
  const raw = process.env[key];
  if (!raw) return fallback.map(slug);
  const parsed = raw
    .split(",")
    .map((s) => slug(s))
    .filter(Boolean);
  return parsed.length ? parsed : fallback.map(slug);
}

export interface WorkflowBinding {
  workflow: Workflow;
  contextGraphId: string;
  spaceName: string;
}

export interface WorkflowMiss {
  workflow: Workflow;
  available: string[];
  reason: string;
}

export function isMiss(value: WorkflowBinding | WorkflowMiss): value is WorkflowMiss {
  return "reason" in value;
}


export async function resolveWorkflows(): Promise<
  { bindings: Record<Workflow, WorkflowBinding | WorkflowMiss> } | ApiFailure
> {
  const decisions = await listDecisions();
  if (isFailure(decisions)) return decisions;

  const bind = (workflow: Workflow): WorkflowBinding | WorkflowMiss => {
    const aliases = SPACE_ALIASES[workflow];
    for (const alias of aliases) {
      const hit = decisions.find((d: DecisionSummary) => slug(d.name ?? "") === alias);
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

export async function loadWorkflowGraph(
  workflow: Workflow,
): Promise<ContextGraph | ApiFailure | WorkflowMiss> {
  const resolved = await resolveWorkflows();
  if (isFailure(resolved)) return resolved;

  const binding = resolved.bindings[workflow];
  if (isMiss(binding)) return binding;

  return getDecision(binding.contextGraphId);
}
