/**
 * The Validator — grounding and structure check on a judgment, before render.
 *
 * PURE. No I/O, no network, no clock. Given RECIPE + FACTS + JUDGMENT it returns a
 * verdict, which is what makes it testable against a saved fixture with every
 * backend switched off.
 *
 * It REJECTS rather than warns. The skill spec is explicit that an ungrounded
 * value, an invented number or a missing slot must not render — because a
 * half-valid judgment on screen is indistinguishable from a whole one, and the
 * reader has no way to tell which half to trust.
 *
 * What it cannot check, and deliberately does not pretend to: whether the
 * judgment is GOOD. That a lead mover was well chosen, or a phrasing apt, is not
 * decidable here. This checks only that every claim is traceable and the shape is
 * exactly what the recipe asked for.
 */

/* ---------- inputs ---------- */

export interface Recipe {
  recipe_id?: string;
  slots: { id: string; skill_fills?: string[]; cap?: number }[];
  render_order?: string[];
}

/** FACTS is read structurally, so it stays `unknown` rather than a mirrored type. */
export type Facts = Record<string, unknown>;
export type Judgment = Record<string, unknown>;

export interface Finding {
  /** `error` blocks the render; `warning` is reported and still renders. */
  level: "error" | "warning";
  /** Which slot it came from, or "*" for whole-output problems. */
  slot: string;
  code: string;
  message: string;
}

export interface Verdict {
  ok: boolean;
  errors: Finding[];
  warnings: Finding[];
}

/* ---------- FACTS path resolution ---------- */

/**
 * Resolve a `basis` path into FACTS, returning every value it reaches.
 *
 * The skill cites paths in its own notation, which is not JSONPath:
 *
 *     goal.value                  a single field
 *     guardrails[].status         that field on EVERY element
 *     movements[2].value          one element by index
 *     concentration[churned_mrr]  an element by its identifying name
 *     trend[churned_mrr][]        a named series, every element
 *
 * Returns `null` when the path does not resolve at all — which is the check that
 * matters, since an unresolvable basis means the claim rests on nothing.
 */
export function resolvePath(facts: Facts, path: string): unknown[] | null {
  const tokens = path
    .split(/[.[]/)
    .map((t) => t.replace(/\]$/, ""))
    .filter((t) => t.length > 0 || t === "");

  /* Re-split preserving empty brackets, which mean "every element". */
  const parts: { key: string; all: boolean; index?: number }[] = [];
  const re = /([A-Za-z_][\w-]*)|\[(\d*)([^\]]*)\]/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(path)) !== null) {
    if (m[1] !== undefined) parts.push({ key: m[1], all: false });
    else if (m[2]) parts.push({ key: "", all: false, index: Number(m[2]) });
    else if (m[3]) parts.push({ key: m[3], all: false });
    else parts.push({ key: "", all: true });
  }
  if (parts.length === 0 || tokens.length === 0) return null;

  let current: unknown[] = [facts];
  for (const part of parts) {
    const next: unknown[] = [];
    for (const node of current) {
      if (node === null || node === undefined) continue;

      if (part.all) {
        if (Array.isArray(node)) next.push(...node);
        else return null;
        continue;
      }
      if (part.index !== undefined) {
        if (Array.isArray(node) && part.index < node.length) next.push(node[part.index]);
        continue;
      }
      if (Array.isArray(node)) {
        /* A name inside brackets on an array identifies an element by its own
           `name` / `movement` / `segment` field — how the skill cites
           `concentration[churned_mrr]`. */
        const hit = node.find((el) => {
          if (typeof el !== "object" || el === null) return false;
          const o = el as Record<string, unknown>;
          return o.name === part.key || o.movement === part.key || o.segment === part.key;
        });
        if (hit !== undefined) next.push(hit);
        continue;
      }
      if (typeof node === "object") {
        const o = node as Record<string, unknown>;
        if (part.key in o) next.push(o[part.key]);
      }
    }
    current = next;
    if (current.length === 0) return null;
  }
  return current;
}

/* ---------- number grounding ---------- */

/** Every finite number anywhere in FACTS, for the invented-number check. */
function collectNumbers(node: unknown, into: Set<number>): Set<number> {
  if (typeof node === "number" && Number.isFinite(node)) into.add(node);
  else if (Array.isArray(node)) for (const el of node) collectNumbers(el, into);
  else if (node && typeof node === "object") {
    for (const v of Object.values(node as Record<string, unknown>)) collectNumbers(v, into);
  }
  return into;
}

/** Numeric literals in a sentence, normalised out of their presentation. */
function numbersIn(text: string): { raw: string; value: number }[] {
  const out: { raw: string; value: number }[] = [];
  /* Matches 36,776 · 4539.6 · 92% · 1.375 · -616.68 — but not a bare year, which
     is a period label rather than a claim about a figure. */
  const re = /-?\d[\d,]*(?:\.\d+)?%?/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const raw = m[0];
    if (/^\d{4}$/.test(raw)) continue;
    const value = Number(raw.replace(/[,%]/g, ""));
    if (Number.isFinite(value)) out.push({ raw, value });
  }
  return out;
}

/**
 * Whether a number in the prose traces to one in FACTS.
 *
 * Presentation is allowed to differ from storage, so a match is accepted when the
 * emitted figure equals a FACTS number after the transformations a renderer
 * legitimately applies: rounding for display, and rate-to-percent scaling
 * (0.9247 shown as 92%, over_index 1.375 shown as 137%). Anything else is an
 * invented number.
 */
function isGrounded(value: number, pool: Set<number>): boolean {
  const near = (a: number, b: number) => {
    if (a === b) return true;
    const scale = Math.max(1, Math.abs(b));
    /* Tolerant enough for a rounded display of the same figure, tight enough that
       a different figure of similar size does not slip through. */
    return Math.abs(a - b) <= Math.max(0.51, scale * 0.005);
  };
  for (const f of pool) {
    if (near(value, f)) return true;
    if (near(value, f * 100)) return true;
    if (near(value, Math.abs(f))) return true;
    if (near(value, Math.abs(f) * 100)) return true;
  }
  return false;
}

/* ---------- the check ---------- */

const err = (slot: string, code: string, message: string): Finding => ({
  level: "error",
  slot,
  code,
  message,
});
const warn = (slot: string, code: string, message: string): Finding => ({
  level: "warning",
  slot,
  code,
  message,
});

export function validateJudgment({
  recipe,
  facts,
  judgment,
}: {
  recipe: Recipe;
  facts: Facts;
  judgment: Judgment;
}): Verdict {
  const findings: Finding[] = [];
  const pool = collectNumbers(facts, new Set<number>());

  const declaredSlots = recipe.slots.map((s) => s.id);

  /* ---- structure: exactly the recipe's slots ---- */
  for (const id of declaredSlots) {
    if (!(id in judgment)) findings.push(err(id, "slot_missing", `the recipe declares slot "${id}" and the judgment omits it`));
  }
  for (const id of Object.keys(judgment)) {
    /* `_`-prefixed keys are metadata, not slots — the recipe and FACTS use the
       same convention for `_note` / `_source`. Skipped rather than rejected so a
       file can carry provenance without failing structure. */
    if (id.startsWith("_")) continue;
    if (!declaredSlots.includes(id)) {
      findings.push(err(id, "slot_unknown", `"${id}" is not a slot in recipe ${recipe.recipe_id ?? "(unnamed)"} — the recipe owns structure`));
    }
  }

  /* ---- per slot: the exact skill_fills, plus a basis ---- */
  for (const slot of recipe.slots) {
    const filled = judgment[slot.id];
    if (filled === undefined) continue;
    if (typeof filled !== "object" || filled === null || Array.isArray(filled)) {
      findings.push(err(slot.id, "slot_shape", `slot "${slot.id}" must be an object of its skill_fills`));
      continue;
    }
    const obj = filled as Record<string, unknown>;

    for (const field of slot.skill_fills ?? []) {
      if (!(field in obj)) {
        findings.push(err(slot.id, "fill_missing", `slot "${slot.id}" is missing the fill "${field}" the recipe named`));
      }
    }
    for (const key of Object.keys(obj)) {
      if (key === "basis") continue;
      if (!(slot.skill_fills ?? []).includes(key)) {
        findings.push(err(slot.id, "fill_unknown", `slot "${slot.id}" returned "${key}", which its skill_fills does not name`));
      }
    }

    /* ---- grounding: a basis of paths that actually resolve ---- */
    const basis = obj.basis;
    if (!Array.isArray(basis) || basis.length === 0) {
      findings.push(err(slot.id, "basis_absent", `slot "${slot.id}" carries no basis — grounding is mandatory, so this cannot render`));
    } else {
      for (const p of basis) {
        if (typeof p !== "string" || p.trim() === "") {
          findings.push(err(slot.id, "basis_malformed", `slot "${slot.id}" has a non-string basis entry`));
          continue;
        }
        if (resolvePath(facts, p) === null) {
          findings.push(err(slot.id, "basis_unresolved", `slot "${slot.id}" cites "${p}", which does not resolve in FACTS`));
        }
      }
    }

    /* ---- no invented numbers in any emitted prose ---- */
    for (const [key, value] of Object.entries(obj)) {
      if (typeof value !== "string") continue;
      for (const n of numbersIn(value)) {
        if (!isGrounded(n.value, pool)) {
          findings.push(
            err(slot.id, "number_invented", `slot "${slot.id}" field "${key}" states ${n.raw}, which appears nowhere in FACTS`),
          );
        }
      }
    }
  }

  /* ---- exactly one flag, never zero ---- */
  const flag = judgment.flag as Record<string, unknown> | undefined;
  if (flag && typeof flag === "object") {
    const wonBy = flag.won_by;
    if (typeof wonBy !== "string" || wonBy.trim() === "") {
      findings.push(err("flag", "won_by_absent", "the flag must record won_by, including \"calm\" when nothing cleared materiality"));
    }
    const target = flag.slot;
    if (typeof target === "string" && target !== "" && wonBy !== "calm" && !declaredSlots.includes(target)) {
      findings.push(err("flag", "flag_slot_unknown", `the flag names winning slot "${target}", which the recipe does not declare`));
    }
    const line = flag.one_liner;
    if (typeof line !== "string" || line.trim() === "") {
      findings.push(err("flag", "flag_empty", "never zero: the flag needs a one_liner even on a calm month"));
    }
  }

  /* ---- tone may not exceed what the facts support ---- */
  const goal = judgment.goal as Record<string, unknown> | undefined;
  const tone = goal?.tone;
  const guardrails = Array.isArray(facts.guardrails) ? (facts.guardrails as Record<string, unknown>[]) : [];
  const statuses = guardrails.map((g) => g.status);
  const anyStatus = statuses.some((s) => typeof s === "string");

  if (typeof tone === "string" && tone !== "plain" && !anyStatus) {
    findings.push(
      err(
        "goal",
        "tone_ungrounded",
        `tone is "${tone}" but every guardrail status is null (no threshold is authored), so no severity exists to justify raising it`,
      ),
    );
  }
  if (typeof tone === "string" && tone === "critical" && !statuses.includes("critical")) {
    findings.push(err("goal", "tone_exceeds", "tone is \"critical\" with no guardrail at critical — never exceed the alarm the facts justify"));
  }
  if (typeof tone === "string" && statuses.includes("critical") && tone !== "critical") {
    findings.push(err("goal", "tone_softens", `a guardrail is critical and tone is "${tone}" — a breach may not be softened`));
  }

  /* ---- lead_mover and concentration must name things that exist ---- */
  const operation = judgment.operation as Record<string, unknown> | undefined;
  if (operation) {
    const movements = Array.isArray(facts.movements) ? (facts.movements as Record<string, unknown>[]) : [];
    const names = movements.map((m) => String(m.name));
    const lead = operation.lead_mover;
    if (typeof lead === "string" && lead !== "" && !names.includes(lead)) {
      findings.push(err("operation", "lead_mover_unknown", `lead_mover "${lead}" is not a movement in FACTS (have: ${names.join(", ") || "none"})`));
    }
    const conc = operation.concentration as Record<string, unknown> | undefined;
    const segment = conc?.segment;
    if (typeof segment === "string" && segment !== "") {
      const base = (facts.base_by_segment ?? {}) as Record<string, unknown>;
      if (!(segment in base)) {
        findings.push(err("operation", "segment_unknown", `concentration names segment "${segment}", absent from base_by_segment`));
      }
    }
    /* `unusual` is a threshold claim about over_index, so it has to match one. */
    if (conc && conc.unusual === true) {
      const rows = Array.isArray(facts.concentration) ? (facts.concentration as Record<string, unknown>[]) : [];
      const row = rows.find((r) => r.movement === lead);
      const oi = typeof row?.over_index === "number" ? row.over_index : null;
      if (oi === null) {
        findings.push(err("operation", "unusual_ungrounded", `concentration is marked unusual but FACTS has no over_index for "${String(lead)}"`));
      } else if (oi < 1.25) {
        findings.push(err("operation", "unusual_below_threshold", `marked unusual at over_index ${oi}, below the 1.25 threshold`));
      }
    }
  }

  /* ---- the forward read: predictive needs a leading signal ---- */
  const coming = judgment.coming as Record<string, unknown> | undefined;
  if (coming) {
    if (coming.mode === "predictive" && (facts.leading === null || facts.leading === undefined)) {
      findings.push(
        err(
          "coming",
          "predictive_without_leading",
          "mode is \"predictive\" but FACTS.leading is null — without a leading signal the read is directional at best",
        ),
      );
    }
    /* The spec's hard limit: the forward read is always if-it-holds, never will.
       A warning rather than an error, because it is a phrasing judgement and the
       claim may still be grounded. */
    const phrasing = coming.phrasing;
    if (typeof phrasing === "string" && /\b(will|going to|expect to|is set to)\b/i.test(phrasing)) {
      findings.push(
        warn("coming", "forward_certainty", `the forward read states certainty ("${phrasing.trim()}") — it must be phrased if-it-holds`),
      );
    }
  }

  /* ---- act may not exceed the recipe's cap, nor invent an entity ---- */
  const act = judgment.act as Record<string, unknown> | undefined;
  if (act && Array.isArray(act.ranked)) {
    const cap = recipe.slots.find((s) => s.id === "act")?.cap;
    if (typeof cap === "number" && act.ranked.length > cap) {
      findings.push(err("act", "cap_exceeded", `act ranked ${act.ranked.length} rows against the recipe's cap of ${cap}`));
    }
    const candidates = Array.isArray(facts.act_candidates) ? (facts.act_candidates as Record<string, unknown>[]) : [];
    const known = candidates.map((c) => String(c.entity));
    for (const row of act.ranked as Record<string, unknown>[]) {
      const entity = row?.entity;
      if (typeof entity === "string" && !known.includes(entity)) {
        findings.push(err("act", "entity_invented", `act names "${entity}", which is not in act_candidates`));
      }
    }
  }

  /* ---- a gap the judgment leaned on anyway is worth saying out loud ---- */
  if (Array.isArray(facts.gaps) && facts.gaps.length > 0) {
    findings.push(
      warn("*", "facts_have_gaps", `FACTS reports ${facts.gaps.length} gap(s); any slot resting on those fields is weaker than it looks`),
    );
  }

  const errors = findings.filter((f) => f.level === "error");
  const warnings = findings.filter((f) => f.level === "warning");
  return { ok: errors.length === 0, errors, warnings };
}
