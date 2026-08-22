
import { register, type Specialist, type SpecialistInput } from "../specialists.ts";
import type { Facts } from "../types.ts";

function delta(value: unknown, prior: unknown): number | null {
  if (typeof value !== "number" || typeof prior !== "number") return null;
  return Number((value - prior).toFixed(4));
}


function ratio(value: unknown, prior: unknown): number | null {
  if (typeof value !== "number" || typeof prior !== "number" || prior === 0) return null;
  return Number((Math.abs(value) / Math.abs(prior) - 1).toFixed(4));
}


function adverse(kind: unknown, d: number | null): boolean | null {
  if (d === null) return null;
  if (kind === "subtract") return d > 0;
  if (kind === "add") return d < 0;
  return null;
}

export const reviewSpecialist: Specialist = {
  name: "review",
  thickness: "thin",
  purpose: "What changed this period, and is the change new",

  async assemble({ scope, surfaceFacts }: SpecialistInput): Promise<{ facts: Facts; probes: [] }> {
    const goal = (surfaceFacts.goal ?? {}) as Record<string, unknown>;
    const movements = Array.isArray(surfaceFacts.movements)
      ? (surfaceFacts.movements as Record<string, unknown>[])
      : [];
    const gaps = Array.isArray(surfaceFacts.gaps) ? [...(surfaceFacts.gaps as string[])] : [];

    const changes = movements.map((m) => {
      const d = delta(m.value, m.prior_value);
      return {
        name: m.name,
        kind: m.kind,
        value: m.value,
        prior_value: m.prior_value ?? null,
        delta: d,
        change_ratio: ratio(m.value, m.prior_value),
        adverse: adverse(m.kind, d),
        by_segment: m.by_segment ?? null,
      };
    });

    const withPrior = changes.filter((c) => c.delta !== null);
    if (withPrior.length === 0) {
      gaps.push("no movement carries a prior_value, so nothing can be read as a change");
    }

    const goalDelta = delta(goal.value, goal.prior);
    if (goalDelta === null) {
      gaps.push("the goal has no prior, so the period cannot be compared to the one before it");
    }


    const ranked = [...changes].sort(
      (a, b) => Math.abs(b.delta ?? 0) - Math.abs(a.delta ?? 0),
    );

    return {
      facts: {
        workflow: scope.workflow,
        shape: "account",
        scope: {
          question: scope.question,
          slot: scope.slot,
          metric: goal.metric ?? null,
        },
        period: surfaceFacts.period ?? null,
        goal: {
          ...goal,
          delta: goalDelta,
          change_ratio: ratio(goal.value, goal.prior),
        },
        changes: ranked,
        guardrails: surfaceFacts.guardrails ?? [],
        base_by_segment: surfaceFacts.base_by_segment ?? {},
        trend: surfaceFacts.trend ?? {},
        gaps,
      },
      probes: [],
    };
  },

  brief({ scope }) {
    return [
      "## SCOPE — the period you are accounting for",
      `Question: ${scope.question}`,
      `Period: ${scope.period.fromtime} to ${scope.period.totime} (${scope.period.grain}).`,
      "Every delta you may state is precomputed in FACTS as `changes[].delta` and",
      "`goal.delta`. Do not subtract anything yourself.",
    ].join("\n");
  },
};

register(reviewSpecialist);
