
import type { Facts, Judgment, Recipe } from "./types.ts";


interface ConditionalAtom {
  atom: string;
  trigger: string;
}

interface RecipeSlot {
  id: string;
  question_voice?: string;
  atoms?: string[];
  conditional_atoms?: ConditionalAtom[];
  cap?: number;
  skill_fills?: string[];
}


type FullRecipe = Omit<Recipe, "slots"> & {
  recipe_id?: string;
  noun_from?: string;
  render_order?: string[];
  slots: RecipeSlot[];
};


export interface PlatedAtom {
  atom: string;
  conditional: boolean;

  data: unknown;
}

export interface PlatedSlot {
  id: string;
  question: string | null;
  atoms: PlatedAtom[];
  fills: Record<string, unknown> | null;
  judged: boolean;
}

export interface PlatingPlan {
  recipeId: string;
  noun: string | null;
  slots: PlatedSlot[];

  notes: string[];
}


function read(source: unknown, path: string): unknown {
  let node: unknown = source;
  for (const key of path.split(".")) {
    if (node === null || node === undefined || typeof node !== "object") return undefined;
    node = (node as Record<string, unknown>)[key];
  }
  return node;
}


export function evaluateTrigger(trigger: string, facts: Facts): boolean {
  const match = /^\s*([A-Za-z_][\w.]*)\s*(==|!=)\s*(.+?)\s*$/.exec(trigger);
  if (!match) return false;

  const [, path, op, rawLiteral] = match;

  if (!path.startsWith("facts.")) return false;

  const actual = read(facts, path.slice("facts.".length));

  let expected: unknown;
  const literal = rawLiteral.replace(/;$/, "").trim();
  if (literal === "true") expected = true;
  else if (literal === "false") expected = false;
  else if (literal === "null") expected = null;
  else if (/^-?\d+(\.\d+)?$/.test(literal)) expected = Number(literal);
  else expected = literal.replace(/^["']|["']$/g, "");

  const left = actual === undefined ? null : actual;
  return op === "==" ? left === expected : left !== expected;
}


type AtomResolver = (facts: Facts, slot: RecipeSlot, fills: Record<string, unknown> | null) => unknown;

const ATOMS: Record<string, AtomResolver> = {
  "goal-readout": (facts) => facts.goal ?? null,
  "guardrail-row": (facts) => facts.guardrails ?? null,
  spread: (facts) => {
    const goal = (facts.goal ?? {}) as Record<string, unknown>;
    return goal.variance_flagged === true ? goal : null;
  },
  waterfall: (facts) => facts.movements ?? facts.changes ?? null,
  "composition-split": (facts, _slot, fills) => {

    if (!facts.movements && Array.isArray(facts.standing)) {
      const rows = facts.standing as Record<string, unknown>[];
      const lead =
        (typeof fills?.leans_on === "string" ? fills.leans_on : null) ??
        (rows.find((r) => typeof r.over_index === "number")?.mover as string | undefined) ??
        (rows[0]?.mover as string | undefined) ??
        null;
      const row = rows.find((r) => r.mover === lead);
      if (!row) return null;
      const scope = (facts.scope ?? {}) as Record<string, unknown>;
      const member = String(scope.member ?? "member");
      const total = typeof row.mover_total === "number" ? Math.abs(row.mover_total) : null;
      const mine = typeof row.value_in_member === "number" ? Math.abs(row.value_in_member) : null;
      return {
        mover: lead,
        by_segment:
          mine !== null && total !== null
            ? { [member]: mine, "everyone else": Math.max(0, total - mine) }
            : null,
        base_by_segment: null,
        concentration: { over_index: row.over_index ?? null },
      };
    }


    const movements = Array.isArray(facts.movements)
      ? (facts.movements as Record<string, unknown>[])
      : Array.isArray(facts.changes)
        ? (facts.changes as Record<string, unknown>[])
        : [];
    const concentration = Array.isArray(facts.concentration)
      ? (facts.concentration as Record<string, unknown>[])
      : [];

    const lead =
      (typeof fills?.lead_mover === "string" ? fills.lead_mover : null) ??
      (typeof fills?.lead_change === "string" ? fills.lead_change : null) ??
      (concentration[0]?.movement as string | undefined) ??
      (movements[0]?.name as string | undefined) ??
      null;
    if (!lead) return null;

    const movement = movements.find((m) => m.name === lead) ?? null;
    return {
      mover: lead,
      by_segment: movement?.by_segment ?? null,
      base_by_segment: facts.base_by_segment ?? null,
      concentration: concentration.find((c) => c.movement === lead) ?? null,
    };
  },
  "entity-labels": (facts) => facts.base_by_segment ?? null,
  "trend-line": (facts) => facts.trend ?? null,
  "leading-signal": (facts) => facts.leading ?? null,
  "act-list": (facts, slot) => {
    const rows = Array.isArray(facts.act_candidates) ? facts.act_candidates : [];
    return typeof slot.cap === "number" ? rows.slice(0, slot.cap) : rows;
  },
  "flag-callout": () => null,


  "member-readout": (facts) => {
    const member = facts.member as Record<string, unknown> | null | undefined;
    if (!member) return null;
    return { member, peers: facts.peers ?? [] };
  },

  "theory-statement": () => null,
  "probe-table": (facts) => facts.probes ?? null,
  "test-readout": (facts) => ({
    confirming_probe: facts.confirming_probe ?? null,
    gaps: facts.gaps ?? [],
  }),
  "verdict-callout": () => null,
  "save-list": () => null,
};


const WORDS_ONLY = new Set([
  "flag-callout",
  "theory-statement",
  "verdict-callout",
  "save-list",
]);

export function knownAtoms(): string[] {
  return Object.keys(ATOMS).sort();
}


export function platingPlan({
  recipe,
  facts,
  judgment,
}: {
  recipe: Recipe;
  facts: Facts;
  judgment?: Judgment | null;
}): PlatingPlan {
  const full = recipe as FullRecipe;
  const notes: string[] = [];


  let noun: string | null = null;
  if (typeof full.noun_from === "string") {
    const fromFacts = read(facts, full.noun_from.replace(/^facts\./, ""));
    const fallback = read(facts, "goal.metric") ?? read(facts, "scope.question");
    const resolved = fromFacts ?? fallback;
    noun = typeof resolved === "string" ? resolved : null;
    if (noun === null) {
      notes.push(`the recipe takes its noun from "${full.noun_from}", which FACTS does not carry`);
    }
  }


  const declared = new Map(full.slots.map((s) => [s.id, s]));
  const order = full.render_order?.length ? full.render_order : full.slots.map((s) => s.id);

  for (const id of order) {
    if (!declared.has(id)) notes.push(`render_order names slot "${id}", which the recipe does not declare`);
  }

  const slots: PlatedSlot[] = [];

  for (const id of order) {
    const slot = declared.get(id);
    if (!slot) continue;

    const raw = judgment ? (judgment as Record<string, unknown>)[id] : undefined;
    const fills =
      raw && typeof raw === "object" && !Array.isArray(raw)
        ? (raw as Record<string, unknown>)
        : null;

    if (judgment && !fills) {
      notes.push(`slot "${id}" has no fills in the judgment — it will draw its figures without words`);
    }

    const atoms: PlatedAtom[] = [];

    for (const atom of slot.atoms ?? []) {
      const resolver = ATOMS[atom];
      if (!resolver) {
        notes.push(`atom "${atom}" in slot "${id}" has no resolver — it will draw empty`);
        atoms.push({ atom, conditional: false, data: null });
        continue;
      }
      const data = resolver(facts, slot, fills);
      if ((data === null || data === undefined) && !WORDS_ONLY.has(atom)) {
        notes.push(`atom "${atom}" in slot "${id}" has nothing to draw from FACTS`);
      }
      atoms.push({ atom, conditional: false, data: data ?? null });
    }


    for (const conditional of slot.conditional_atoms ?? []) {
      if (!evaluateTrigger(conditional.trigger, facts)) continue;
      const resolver = ATOMS[conditional.atom];
      const data = resolver ? resolver(facts, slot, fills) : null;
      if (!resolver) {
        notes.push(`conditional atom "${conditional.atom}" in slot "${id}" has no resolver`);
      }
      atoms.push({ atom: conditional.atom, conditional: true, data: data ?? null });
    }

    slots.push({
      id,
      question:
        typeof slot.question_voice === "string"
          ? slot.question_voice.replace(/\{noun\}/g, noun ?? "this")
          : null,
      atoms,
      fills,
      judged: fills !== null,
    });
  }

  return {
    recipeId: String(full.recipe_id ?? "(unnamed)"),
    noun,
    slots,
    notes,
  };
}
