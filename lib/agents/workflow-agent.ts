
import { cachedAssembleRevenueFacts } from "../facts/revenue-cache.ts";
import { isFailure } from "../context/client.ts";
import { isMiss, loadWorkflowGraph, type WorkflowMiss } from "../context/workflows.ts";
import type { ContextGraph } from "../context/types.ts";
import type { Workflow } from "../types.ts";
import { isLibraryError, loadRecipePair } from "./library.ts";
import { platingPlan, type PlatingPlan } from "./render.ts";

import "./subagents/deeper-why.ts";
import "./subagents/focus.ts";
import "./subagents/review.ts";
import { spawn, specialist, specialistNames, type InheritedFacts } from "./specialists.ts";
import { runWorker } from "./worker.ts";
import type { Facts, SpawnScope, SubAgentResult, WorkerResult } from "./types.ts";


interface Binding {
  surfaceSkill: string;
  assemble: (graph: ContextGraph) => Promise<Facts>;
}


const BINDINGS: Partial<Record<Workflow, Binding>> = {
  revenue: {
    surfaceSkill: "revenue-surface",

    assemble: async (graph) => (await cachedAssembleRevenueFacts(graph)) as unknown as Facts,
  },
};

export function hasAgent(workflow: Workflow): boolean {
  return workflow in BINDINGS;
}

export function agentWorkflows(): Workflow[] {
  return Object.keys(BINDINGS) as Workflow[];
}


export interface SurfaceResult extends WorkerResult {
  workflow: Workflow;
  contextGraphId: string;

  facts: Facts;
  renderOrder: string[];
  skill: string;
  recipeId: string;
  plating: PlatingPlan;
}


const BEAT_TO_SLOT: Record<string, string> = {
  goal: "goal",
  operation: "operation",
  movement: "operation",
  coming: "coming",
  trend: "coming",
  act: "act",
  worklist: "act",
  flag: "flag",
  "where does recurring revenue stand right now?": "goal",
  "what is moving it?": "operation",
  "what moved recurring revenue - and where?": "operation",
  "what moved recurring revenue — and where?": "operation",
  "what's coming?": "coming",
  "what is coming?": "coming",
  "what needs me today?": "act",
  "who needs me?": "act",
};

function slotForBeat(label: string): string | null {
  const text = label.trim().toLowerCase();
  const exact = BEAT_TO_SLOT[text];
  if (exact) return exact;
  if (text.includes("coming") || text.includes("trend")) return "coming";
  if (text.includes("need") || text.includes("worklist") || text.includes("action")) return "act";
  if (text.includes("moving") || text.includes("moved") || text.includes("driver")) return "operation";
  if (text.includes("stand") || text.includes("goal") || text.includes("summary")) return "goal";
  if (text.includes("flag") || text.includes("risk")) return "flag";
  return null;
}


function recipeWithOrder(recipe: Record<string, unknown>, order?: string[]): Record<string, unknown> {
  if (!order?.length) return recipe;
  const slots = Array.isArray(recipe.slots)
    ? recipe.slots
        .map((slot) =>
          slot && typeof slot === "object" && "id" in slot
            ? String((slot as { id: unknown }).id)
            : null,
        )
        .filter((id): id is string => Boolean(id))
    : [];
  const mapped = order
    .map(slotForBeat)
    .filter((slot): slot is string => typeof slot === "string")
    .filter((slot) => slots.includes(slot));
  if (!mapped.length) return recipe;
  const existing =
    Array.isArray(recipe.render_order) && recipe.render_order.length
      ? recipe.render_order.map(String)
      : slots;
  return {
    ...recipe,
    render_order: [...mapped, ...existing.filter((slot) => !mapped.includes(slot))],
  };
}


export async function openSurface(
  workflow: Workflow,
  order?: string[],
): Promise<SurfaceResult | { error: string }> {
  const binding = BINDINGS[workflow];
  if (!binding) {
    return { error: `no workflow agent is bound for "${workflow}" — see BINDINGS in lib/agents/workflow-agent.ts` };
  }

  const graph = await loadWorkflowGraph(workflow);
  if (isMiss(graph as WorkflowMiss)) {
    return { error: `${workflow} is not modelled on this workspace — ${(graph as WorkflowMiss).reason}` };
  }
  if (isFailure(graph)) {
    return { error: `the intelligence layer is unavailable — ${graph.error}` };
  }
  const g = graph as ContextGraph;


  let facts: Facts;
  try {
    facts = await binding.assemble(g);
  } catch (error) {
    return { error: `the facts for ${workflow} could not be assembled — ${(error as Error).message}` };
  }

  const pair = await loadRecipePair(binding.surfaceSkill);
  if (isLibraryError(pair)) return pair;

  const orderedSpec = recipeWithOrder(pair.spec as Record<string, unknown>, order);
  const orderedPair = { ...pair, spec: orderedSpec as typeof pair.spec };
  const result = await runWorker({ pair: orderedPair, facts });
  const plating = platingPlan({
    recipe: orderedPair.spec,
    facts,
    judgment: result.renderable ? result.judgment : null,
  });

  return {
    ...result,
    workflow,
    contextGraphId: g.context_graph_id,
    facts,
    renderOrder:
      (orderedPair.spec.render_order as string[] | undefined) ??
      orderedPair.spec.slots.map((s) => s.id),
    skill: pair.id,
    recipeId: String(pair.spec.recipe_id ?? pair.id),
    plating,
  };
}


const ROUTES: Record<string, string | null> = {
  flag: "deeper-why",
  operation: "deeper-why",
  goal: "deeper-why",
  coming: "deeper-why",
  period: "review",
  member: "focus",
  act: null,
};


export function routeFor(slot: string, focus?: { member?: string } | null): string | null {
  if (focus?.member) return "focus";
  return ROUTES[slot] ?? null;
}

export function routableSlots(): string[] {
  return Object.keys(ROUTES).filter((slot) => ROUTES[slot] !== null);
}

export { specialistNames };


export async function tapFlag({
  workflow,
  contextGraphId,
  slot,
  question,
  facts,
  focus,
  specialist: requested,
}: {
  workflow: Workflow;
  contextGraphId: string;
  slot: string;
  question: string;
  facts: Facts;
  focus?: { dimension: string; member: string } | null;
  specialist?: string;
}): Promise<SubAgentResult | { error: string }> {
  const name = requested ?? routeFor(slot, focus);
  if (!name) {
    return { error: `nothing is routed for a tap on "${slot}" — routable: ${routableSlots().join(", ")}` };
  }
  if (!specialist(name)) {
    return { error: `no specialist named "${name}" — registered: ${specialistNames().join(", ")}` };
  }


  const movements = Array.isArray(facts.movements)
    ? (facts.movements as Record<string, unknown>[])
    : [];
  const concentration = Array.isArray(facts.concentration)
    ? (facts.concentration as Record<string, unknown>[])
    : [];

  const goal = (facts.goal ?? {}) as Record<string, unknown>;
  const leadName =
    (concentration[0]?.movement as string | undefined) ??
    (movements[0]?.name as string | undefined) ??
    (goal.metric as string | undefined);

  if (!leadName) {
    return { error: "the surface facts name no metric to investigate" };
  }

  const period = (facts.period ?? {}) as Record<string, unknown>;
  const dimension =
    focus?.dimension ??
    (typeof facts.primary_dimension === "string" ? facts.primary_dimension : "segment");

  const scope: SpawnScope = {
    workflow,
    contextGraphId,
    slot,
    question,
    focus: focus ?? null,
    period: {

      fromtime: widen(String(period.current ?? ""), "start"),
      totime: widen(String(period.current ?? ""), "end"),
      grain: String(period.grain ?? "month"),
    },
  };

  const inherited: InheritedFacts = {
    movement: movements.find((m) => m.name === leadName) ?? null,
    concentration: concentration.find((c) => c.movement === leadName) ?? null,
    goal,
  };

  return spawn(name, {
    scope,
    inherited,
    surfaceFacts: facts,
    metric: leadName,
    dimension,
  });
}

function widen(label: string, edge: "start" | "end"): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(label)) return label;
  if (!/^\d{4}-\d{2}$/.test(label)) return label;
  if (edge === "start") return `${label}-01`;
  const [y, m] = label.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}
