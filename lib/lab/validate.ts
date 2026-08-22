


export interface Recipe {
  recipe_id?: string;
  slots: { id: string; skill_fills?: string[]; cap?: number }[];
  render_order?: string[];
}

export type Facts = Record<string, unknown>;
export type Judgment = Record<string, unknown>;

export interface Finding {
  level: "error" | "warning";
  slot: string;
  code: string;
  message: string;
}

export interface Verdict {
  ok: boolean;
  errors: Finding[];
  warnings: Finding[];
}


export function resolvePath(facts: Facts, path: string): unknown[] | null {
  const tokens = path
    .split(/[.[]/)
    .map((t) => t.replace(/\]$/, ""))
    .filter((t) => t.length > 0 || t === "");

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

    let traversed = false;

    for (const node of current) {
      if (node === null || node === undefined) continue;

      if (part.all) {
        if (Array.isArray(node)) {
          traversed = true;
          next.push(...node);
        } else return null;
        continue;
      }
      if (part.index !== undefined) {
        if (Array.isArray(node) && part.index < node.length) next.push(node[part.index]);
        continue;
      }
      if (Array.isArray(node)) {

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
        if (part.key in o) {
          traversed = true;
          next.push(o[part.key]);
        }
      }
    }
    current = next;
    if (current.length === 0) {

      return traversed ? [] : null;
    }
  }
  return current;
}


function collectNumbers(node: unknown, into: Set<number>): Set<number> {
  if (typeof node === "number" && Number.isFinite(node)) into.add(node);
  else if (Array.isArray(node)) for (const el of node) collectNumbers(el, into);
  else if (node && typeof node === "object") {
    for (const v of Object.values(node as Record<string, unknown>)) collectNumbers(v, into);
  }
  return into;
}

function numbersIn(text: string): { raw: string; value: number }[] {
  const out: { raw: string; value: number }[] = [];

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


function isGrounded(value: number, pool: Set<number>): boolean {
  const near = (a: number, b: number) => {
    if (a === b) return true;
    const scale = Math.max(1, Math.abs(b));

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

function collectStrings(node: unknown, into: { path: string; value: string }[], path = "") {
  if (typeof node === "string") {
    into.push({ path, value: node });
    return;
  }
  if (Array.isArray(node)) {
    node.forEach((el, i) => collectStrings(el, into, `${path}[${i}]`));
    return;
  }
  if (node && typeof node === "object") {
    for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
      if (key === "basis") continue;
      collectStrings(value, into, path ? `${path}.${key}` : key);
    }
  }
}

function stringsInSlot(slot: Record<string, unknown>): { path: string; value: string }[] {
  const out: { path: string; value: string }[] = [];
  collectStrings(slot, out);
  return out;
}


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

  for (const id of declaredSlots) {
    if (!(id in judgment)) findings.push(err(id, "slot_missing", `the recipe declares slot "${id}" and the judgment omits it`));
  }
  for (const id of Object.keys(judgment)) {

    if (id.startsWith("_")) continue;
    if (!declaredSlots.includes(id)) {
      findings.push(err(id, "slot_unknown", `"${id}" is not a slot in recipe ${recipe.recipe_id ?? "(unnamed)"} — the recipe owns structure`));
    }
  }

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

          const root = p.split(/[.[]/)[0];
          if (declaredSlots.includes(root)) {
            findings.push(
              err(
                slot.id,
                "basis_is_judgment",
                `slot "${slot.id}" cites "${p}", which is a field of the judgment rather than a path into FACTS — cite the facts that reading rested on`,
              ),
            );
          } else {
            findings.push(err(slot.id, "basis_unresolved", `slot "${slot.id}" cites "${p}", which does not resolve in FACTS`));
          }
        }
      }
    }

    for (const text of stringsInSlot(obj)) {
      for (const n of numbersIn(text.value)) {
        if (!isGrounded(n.value, pool)) {
          findings.push(
            err(
              slot.id,
              "number_invented",
              `slot "${slot.id}" field "${text.path}" states ${n.raw}, which appears nowhere in FACTS`,
            ),
          );
        }
      }
    }
  }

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

  const factsGoal = (facts.goal ?? null) as Record<string, unknown> | null;
  const targetAuthored = typeof factsGoal?.target === "number";
  if (!targetAuthored) {
    for (const slot of declaredSlots) {
      const filled = judgment[slot];
      if (typeof filled !== "object" || filled === null || Array.isArray(filled)) continue;
      for (const text of stringsInSlot(filled as Record<string, unknown>)) {
        const saysAbsent =
          /\b(no|without|missing|not|unavailable|null)\b[^.]{0,40}\b(target|plan line|plan)\b/i.test(text.value) ||
          /\b(target|plan line|plan)\b[^.]{0,40}\b(no|without|missing|not|unavailable|null)\b/i.test(text.value);
        if (!saysAbsent && /\b(target|plan line|against plan|below plan|above plan)\b/i.test(text.value)) {
          findings.push(
            err(
              slot,
              "target_unauthored",
              `slot "${slot}" field "${text.path}" mentions a target/plan line, but FACTS.goal.target is null`,
            ),
          );
        }
      }
    }
  }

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


  const where = judgment.where as Record<string, unknown> | undefined;
  const change = judgment.change as Record<string, unknown> | undefined;
  if (where) {
    const conc = where.concentration as Record<string, unknown> | undefined;
    const segment = conc?.segment;
    const base = (facts.base_by_segment ?? {}) as Record<string, number>;

    if (typeof segment === "string" && segment !== "" && !(segment in base)) {
      findings.push(err("where", "segment_unknown", `concentration names segment "${segment}", absent from base_by_segment`));
    }

    if (conc && conc.unusual === true && typeof segment === "string") {
      const rows = Array.isArray(facts.changes) ? (facts.changes as Record<string, unknown>[]) : [];
      const lead = rows.find((r) => r.name === change?.lead_change) ?? rows[0];
      const split = (lead?.by_segment ?? null) as Record<string, number> | null;
      const weight = base[segment];

      if (!split || typeof split[segment] !== "number") {
        findings.push(
          err("where", "unusual_ungrounded", `concentration is marked unusual but the lead change carries no by_segment share for "${segment}"`),
        );
      } else if (typeof weight === "number" && weight > 0) {
        const total = Object.values(split).reduce((sum, v) => sum + Math.abs(Number(v) || 0), 0);
        const share = total > 0 ? Math.abs(split[segment]) / total : 0;
        const overIndex = share / weight;
        if (overIndex < 1.25) {
          findings.push(
            err(
              "where",
              "unusual_below_threshold",
              `marked unusual at over-index ${overIndex.toFixed(2)} (${(share * 100).toFixed(1)}% of the change against ${(weight * 100).toFixed(1)}% of the book), below the 1.25 threshold`,
            ),
          );
        }
      }
    }
  }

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

    const phrasing = coming.phrasing;
    if (typeof phrasing === "string" && /\b(will|going to|expect to|is set to)\b/i.test(phrasing)) {
      findings.push(
        warn("coming", "forward_certainty", `the forward read states certainty ("${phrasing.trim()}") — it must be phrased if-it-holds`),
      );
    }
  }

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

  if (Array.isArray(facts.gaps) && facts.gaps.length > 0) {
    findings.push(
      warn("*", "facts_have_gaps", `FACTS reports ${facts.gaps.length} gap(s); any slot resting on those fields is weaker than it looks`),
    );
  }

  const errors = findings.filter((f) => f.level === "error");
  const warnings = findings.filter((f) => f.level === "warning");
  return { ok: errors.length === 0, errors, warnings };
}
