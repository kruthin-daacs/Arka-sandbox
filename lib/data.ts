
import type {
  AtlasBandLive,
  ComposedGoal,
  ComposedGuardrail,
  ContextPayload,
  DeepenQuestion,
  ModelScope,
  Provenance,
} from "./context/compose";
import type { ChipGuardrail } from "./context/adapt";

import ATLAS_FIXTURE from "./context/fixtures/atlas.json" with { type: "json" };
import type {
  BridgeStep,
  DeferOption,
  FunnelTrack,
  ModelCell,
  ModelTag,
  MoveKeyEntry,
  PlanBeat,
  Severity,
  PlanKind,
  ThreadKind,
  View,
  Workflow,
} from "./types";
import { RUNNABLE_WORKFLOWS } from "./types.ts";

export type ModelTagGroups = Record<"metrics" | "slices" | "things", ModelTag[]>;


export const SEV_LABEL: Record<Severity, { label: string }> = {
  nominal: { label: "Nominal" },
  watchful: { label: "Watchful" },
  critical: { label: "Critical" },
};

export const MOVE_KEY: MoveKeyEntry[] = [
  { label: "Nominal", color: "var(--pos)" },
  { label: "Watchful", color: "var(--caution)" },
  { label: "Critical", color: "var(--neg)" },
  { label: "Not modelled", color: "var(--border-3)" },
];

export const DEFER: DeferOption[] = [
  { kind: "snooze", label: "Snooze 3 days" },
  { kind: "reassign", label: "Reassign" },
  { kind: "dismiss", label: "Dismiss" },
];


let live: ContextPayload | null = null;

export function setLive(next: ContextPayload | null): void {
  live = next;
}

export function livePayload(): ContextPayload | null {
  return live;
}

export function isLive(): boolean {
  return Boolean(live?.anyLive);
}

const workflowCtx = (wf: Workflow) => live?.workflows?.[wf];


export function provenanceFor(wf: Workflow): Provenance | null {
  return workflowCtx(wf)?.provenance ?? null;
}

export function windowFor(wf: Workflow): { fromtime: string; totime: string } | null {
  return workflowCtx(wf)?.window ?? null;
}

export function cadenceFor(wf: Workflow): string | null {
  return workflowCtx(wf)?.cadence ?? null;
}

export function spaceNameFor(wf: Workflow): string | null {
  return workflowCtx(wf)?.spaceName ?? null;
}


export function graphIdFor(wf: Workflow): string | null {
  return workflowCtx(wf)?.contextGraphId ?? null;
}


export function funnelMetricsFor(wf: Workflow): string[] {
  const funnels = workflowCtx(wf)?.funnels ?? [];
  const first = funnels[0];
  return first ? first.steps.map((s) => s.metric).filter(Boolean) : [];
}


export function skillForKind(kind: PlanKind, wf: Workflow): string | null {
  return live?.recipes.value?.[`${kind}:${wf}`]?.skill ?? null;
}

export function missFor(wf: Workflow): string | null {
  return workflowCtx(wf)?.miss ?? null;
}


export function goalFor(wf: Workflow): ComposedGoal | null {
  return workflowCtx(wf)?.goal ?? null;
}

export function driversFor(wf: Workflow): ComposedGuardrail[] {
  return workflowCtx(wf)?.drivers ?? [];
}


export function desiredDirections(wf: Workflow): Record<string, string | null> {
  const ctx = workflowCtx(wf);
  if (!ctx) return {};
  const out: Record<string, string | null> = {};
  ctx.drivers.forEach((d, i) => {
    out[d.id] = ctx.driverDirections[i] ?? null;
  });
  return out;
}


export function guardrailMetricsFor(wf: Workflow): ComposedGuardrail[] {
  return workflowCtx(wf)?.guardrails ?? [];
}


export function bandsLive(): AtlasBandLive[] {
  if (live?.atlas.value?.length) return live.atlas.value;

  return (ATLAS_FIXTURE as AtlasBandLive[])
    .map((band) => ({
      ...band,
      nodes: band.nodes.filter(
        (n) => !n.workflow || (RUNNABLE_WORKFLOWS as string[]).includes(n.workflow),
      ),
    }))
    .filter((band) => band.nodes.length > 0);
}

export function atlasProvenance(): Provenance | null {
  return { source: "graph", window: null };
}

export function levelsLive(): string[] {
  return bandsLive().map((b) => b.cadence);
}


export function guardrailsFor(wf: Workflow): ChipGuardrail[] {
  return live?.overlaySections?.[wf]?.guardrails ?? [];
}

export function funnelFor(wf: Workflow): FunnelTrack[] {
  return live?.overlaySections?.[wf]?.funnel ?? [];
}


export function bridgeFor(wf: Workflow): BridgeStep[] {
  return live?.overlaySections?.[wf]?.bridge ?? [];
}

/** Why the bridge is empty, when it is. Null when it drew. */
export function bridgeGapFor(wf: Workflow): string | null {
  return live?.overlaySections?.[wf]?.bridgeGap ?? null;
}

export function modelTagsForLive(wf: Workflow): ModelTagGroups {
  return (
    live?.overlaySections?.[wf]?.modelTags ?? { metrics: [], slices: [], things: [] }
  );
}

export function modelScopeFor(wf: Workflow): ModelScope | null {
  return live?.model?.[wf] ?? null;
}


export function modelCellsFor(wf: Workflow): ModelCell[] {
  const ctx = workflowCtx(wf);
  if (!ctx || ctx.miss) return [];

  const cells: ModelCell[] = [];
  const join = (xs: { label: string; val: string }[]) =>
    xs.map((x) => `${x.label} ${x.val}`).join(" · ");

  if (ctx.spaceName) cells.push({ k: "Space", v: ctx.spaceName });
  if (ctx.cadence) cells.push({ k: "Cadence", v: ctx.cadence });
  if (ctx.window) cells.push({ k: "Window", v: `${ctx.window.fromtime} → ${ctx.window.totime}` });
  if (ctx.goal) {
    cells.push({
      k: "Goal",
      v: `${ctx.goal.label} = ${ctx.goal.value}${
        ctx.goal.target !== null ? ` (target ${ctx.goal.targetValue ?? ctx.goal.target})` : " (no target declared)"
      }`,
      span: "2",
    });
  }
  if (ctx.drivers.length) cells.push({ k: "Drivers", v: join(ctx.drivers), span: "2" });
  if (ctx.guardrails.length) cells.push({ k: "Guardrails", v: join(ctx.guardrails), span: "2" });
  if (ctx.slices.length) cells.push({ k: "Slices", v: ctx.slices.join(", "), span: "2" });
  for (const f of ctx.funnels) {
    cells.push({ k: `Funnel · ${f.label}`, v: f.steps.map((s) => s.name).join(" → "), span: "2" });
  }
  return cells;
}


export function deepenLive(): DeepenQuestion[] {
  return live?.deepen.value ?? [];
}


export function planBeatsLive(kind: PlanKind, wf: Workflow): PlanBeat[] {
  const recipe = live?.recipes.value?.[`${kind}:${wf}`];
  return recipe ? recipe.beats.map((b) => ({ ...b })) : [];
}


export function addableBeatsLive(wf: Workflow): PlanBeat[] {
  return live?.addableBeats.value?.[wf] ?? [];
}


export function buildBeatsFor(view: View, wf: Workflow, confirmed?: string[]): string[] {
  if (confirmed?.length) {
    return view === "surface" && wf === "revenue"
      ? ["Composing the surface read", ...confirmed]
      : confirmed;
  }
  const kind: PlanKind = view === "surface" ? "surface" : view === "focus" ? "focus" : "review";
  const beats = planBeatsLive(kind, wf);
  if (beats.length) {
    const questions = beats.map((b) => b.q);
    return view === "surface" && wf === "revenue"
      ? ["Composing the surface read", ...questions]
      : questions;
  }

  const ctx = workflowCtx(wf);
  if (!ctx || ctx.miss) return [];
  const steps: string[] = [];
  if (ctx.goal) steps.push(`Reading ${ctx.goal.label}`);
  if (ctx.drivers.length) steps.push("Reading the drivers");
  if (ctx.guardrails.length) steps.push("Checking the guardrails");
  for (const f of ctx.funnels) steps.push(`Walking the ${f.label} funnel`);
  return steps;
}

export function periodsFor(wf: Workflow): string[] {
  const ctx = workflowCtx(wf);
  const cadences = new Set<string>();
  if (ctx?.cadence) cadences.add(ctx.cadence);
  return [...cadences];
}


export function sliceMembersFor(wf: Workflow): string[] {
  const ctx = workflowCtx(wf);
  const primary = ctx?.slices?.[0];
  if (!primary) return [];
  return ctx?.sliceMembers?.[primary] ?? [];
}

export function forWhomFor(wf: Workflow): string[] {
  return workflowCtx(wf)?.slices ?? [];
}


export function slicesFor(wf: Workflow): string[] {
  return workflowCtx(wf)?.slices ?? [];
}


export function skillsLive(): { name: string; axis: string; runnable?: ThreadKind }[] {
  const declared = live?.skills.value ?? [];
  const recipes = live?.recipes.value ?? {};


  const runnableAs = new Map<string, ThreadKind>();
  for (const [key, recipe] of Object.entries(recipes)) {
    const kind = key.split(":")[0] as ThreadKind;
    runnableAs.set(recipe.skill, kind);
  }

  const reachable = declared.filter((s) => runnableAs.has(s.skillName));


  const pool = reachable.length ? reachable : declared;

  return pool.map((s) => ({
    name: s.title,
    axis: s.cadence ?? "",
    runnable: runnableAs.get(s.skillName),
  }));
}

export function skillsProvenance(): Provenance | null {
  return live?.skills.provenance ?? null;
}
