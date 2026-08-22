
import type { Facts, Probe, SpawnScope, SubAgentResult } from "./types.ts";
import { isLibraryError, loadRecipePair } from "./library.ts";
import { platingPlan } from "./render.ts";
import { runWorker } from "./worker.ts";

export interface InheritedFacts {
  movement?: Record<string, unknown> | null;
  concentration?: Record<string, unknown> | null;
  goal?: Record<string, unknown> | null;
}

export interface SpecialistInput {
  scope: SpawnScope;
  inherited: InheritedFacts;
  surfaceFacts: Facts;
  metric: string;
  dimension: string;
}

export interface Specialist {
  name: string;
  thickness: "thin" | "thick";
  purpose: string;

  assemble(input: SpecialistInput): Promise<{ facts: Facts; probes: Probe[] }>;
  brief?(input: SpecialistInput, facts: Facts): string;
}


const REGISTRY = new Map<string, Specialist>();

export function register(specialist: Specialist): void {
  REGISTRY.set(specialist.name, specialist);
}

export function specialist(name: string): Specialist | null {
  return REGISTRY.get(name) ?? null;
}

export function specialistNames(): string[] {
  return [...REGISTRY.keys()].sort();
}


export async function spawn(
  name: string,
  input: SpecialistInput,
): Promise<SubAgentResult | { error: string }> {
  const spec = REGISTRY.get(name);
  if (!spec) {
    return { error: `no specialist named "${name}" — registered: ${specialistNames().join(", ") || "none"}` };
  }

  const pair = await loadRecipePair(spec.name);
  if (isLibraryError(pair)) return pair;

  let assembled: { facts: Facts; probes: Probe[] };
  try {
    assembled = await spec.assemble(input);
  } catch (error) {
    return { error: `${spec.name} could not assemble its facts — ${(error as Error).message}` };
  }

  const result = await runWorker({
    pair,
    facts: assembled.facts,
    extraContext: spec.brief?.(input, assembled.facts),
  });

  const plating = platingPlan({
    recipe: pair.spec,
    facts: assembled.facts,
    judgment: result.renderable ? result.judgment : null,
  });

  return { ...result, scope: input.scope, probes: assembled.probes, facts: assembled.facts, plating };
}
