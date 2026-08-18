#!/usr/bin/env node
/**
 * Check a skill file before trusting the screen.
 *
 *   node --env-file=.env.local tools/check-skill.mjs            # every skill, every workflow
 *   node --env-file=.env.local tools/check-skill.mjs revenue    # one skill, run for real
 *
 * Editing a skill is editing a YAML file, and the two mistakes that file invites
 * are silent on screen. A `target:` naming something the graph does not declare
 * comes back "unavailable"; an `atom:` the engine will not run comes back with a
 * validation error — and the plan overlay draws both as an ordinary beat, so six
 * dead steps look exactly like six live ones until you read the numbers.
 *
 * So this checks the two things separately, and says which it is:
 *
 *   RESOLVE — does every `target` point at something this graph declares? Pure
 *             lookup against the graph's own dcg_config, no queries, instant.
 *   RUN     — does each step actually answer? One real warehouse query per step,
 *             which is the only way to catch "the atom needs a dimension" or a
 *             metric whose SQL is broken.
 *
 * It also prints which skill each WORKFLOW resolves to, because that mapping is
 * the one that produced a Revenue plan made of Activation questions: the service
 * ships `review` named "Accounting for Activation", and a workflow with no skill
 * of its own falls back to it.
 *
 * Exits 1 if anything failed, so it works as a pre-commit check as-is.
 */
import { getDecision, getSkill, isFailure, listSkills } from "../lib/context/client.ts";
import { resolveWorkflows, isMiss } from "../lib/context/workflows.ts";

const bold = (s) => `\x1b[1m${s}\x1b[0m`;
const dim = (s) => `\x1b[2m${s}\x1b[0m`;
const green = (s) => `\x1b[32m${s}\x1b[0m`;
const yellow = (s) => `\x1b[33m${s}\x1b[0m`;
const red = (s) => `\x1b[31m${s}\x1b[0m`;

const WORKFLOWS = ["revenue", "activation"];

/** Mirrors resolveSkillFor in lib/context/compose.ts — a skill named for the
 *  workflow wins, else the generic `review`. Kept in step with that function by
 *  hand; if they drift, this tool lies about what the app will do. */
function resolveSkillFor(workflow, available) {
  if (available.has(workflow)) return workflow;
  return available.has("review") ? "review" : null;
}

/**
 * Does this target resolve against the graph? Same grammar as the service's
 * resolve_target, reimplemented because the answer has to be available without
 * running a query — a run takes seconds per step and this is the check you want
 * on every save.
 */
function resolveTarget(dcg, target) {
  if (!target) return { ok: false, why: "no target declared" };
  if (target === "goal_metric") {
    const name = dcg.goal_metric?.name;
    return name ? { ok: true, value: name } : { ok: false, why: "the graph declares no goal_metric" };
  }
  if (target === "primary_dimension") {
    const name = dcg.primary_dimension;
    return name ? { ok: true, value: name } : { ok: false, why: "the graph declares no primary_dimension" };
  }
  const funnel = /^funnels\[(.+)\]$/.exec(target);
  if (funnel) {
    const declared = Object.keys(dcg.funnels ?? {});
    const stages = (dcg.funnels ?? {})[funnel[1]];
    if (!stages?.length) {
      return {
        ok: false,
        why: declared.length
          ? `no funnel named '${funnel[1]}' — this graph declares ${declared.join(", ")}`
          : "this graph declares no funnels at all",
      };
    }
    return { ok: true, value: stages.map((s) => s.metric).join(" → ") };
  }
  const bucketed = /^(driver_metrics|guardrail_metrics|input_lever_metrics)\[(\d+)\]$/.exec(target);
  if (bucketed) {
    const [, bucket, idx] = bucketed;
    const items = dcg[bucket] ?? [];
    const hit = items[Number(idx)];
    return hit
      ? { ok: true, value: hit.name }
      : {
          ok: false,
          why: `${bucket}[${idx}] is out of range — the graph declares ${items.length} (${items
            .map((m) => m.name)
            .join(", ")})`,
        };
  }
  return { ok: false, why: `'${target}' is not a target the service understands` };
}

/** A step's readings, if the atom produced any. `reading:` only names which to show. */
function readingsIn(step) {
  const data = step.data;
  if (!data || Array.isArray(data)) return [];
  return Object.keys(data).filter((k) => k.endsWith("_interpretation") && data[k]);
}

const only = process.argv[2] ?? null;
let failed = false;

const listed = await listSkills();
if (isFailure(listed)) {
  console.error(red(`cannot list skills — ${listed.error}`));
  process.exit(1);
}
const available = new Set(listed.map((s) => s.skill_name));

const resolvedWorkflows = await resolveWorkflows();
if (isFailure(resolvedWorkflows)) {
  console.error(red(`cannot resolve workflows — ${resolvedWorkflows.error}`));
  process.exit(1);
}

/* ---------- which skill each screen will use ---------- */

console.log(bold("\nWhich skill each workflow runs"));
const graphs = {};
for (const wf of WORKFLOWS) {
  const binding = resolvedWorkflows.bindings[wf];
  const skill = resolveSkillFor(wf, available);
  if (isMiss(binding)) {
    console.log(`  ${wf.padEnd(11)} ${yellow("no graph")}  ${dim(binding.reason)}`);
    continue;
  }
  graphs[wf] = binding;
  const header = listed.find((s) => s.skill_name === skill);
  const own = skill === wf;
  console.log(
    `  ${wf.padEnd(11)} → ${(skill ?? "none").padEnd(10)} ${dim(`"${header?.name ?? "?"}"`)}` +
      (own ? green("  its own") : yellow("  fallback")),
  );
  if (!own && skill) {
    console.log(
      dim(
        `              ${wf} has no skill of its own, so it borrows ${skill}. ` +
          `Add ${wf}.yaml on the service to give it one.`,
      ),
    );
  }
}

/* ---------- each skill, checked ---------- */

for (const summary of listed) {
  const name = summary.skill_name;
  if (only && name !== only) continue;

  const skill = await getSkill(name);
  if (isFailure(skill)) {
    console.log(`\n${bold(name)} ${red("could not be read")} ${dim(skill.error)}`);
    failed = true;
    continue;
  }

  /* Check against the graph this skill will actually be run on. A skill is
     space-agnostic, so "does this target resolve" has no answer in the
     abstract — only against a graph. */
  const wf = WORKFLOWS.find((w) => resolveSkillFor(w, available) === name);
  const binding = wf ? graphs[wf] : null;

  console.log(`\n${bold(name)} ${dim(`"${skill.name}"`)} · ${skill.steps?.length ?? 0} steps`);
  if (!binding) {
    console.log(
      yellow("  no workflow resolves to this skill, so there is no graph to check it against"),
    );
    continue;
  }
  console.log(dim(`  against ${binding.spaceName} (${binding.contextGraphId})`));

  const graph = await getDecision(binding.contextGraphId);
  if (isFailure(graph)) {
    console.log(red(`  cannot read the graph — ${graph.error}`));
    failed = true;
    continue;
  }
  const dcg = graph.dcg_config ?? {};

  console.log(dim("\n  RESOLVE — does each target exist on this graph?"));
  for (const [i, step] of (skill.steps ?? []).entries()) {
    const n = String(i + 1).padStart(2);
    if (step.atom === "not_implemented") {
      console.log(`  ${n}. ${yellow("declared unbuilt")} ${dim(step.reason ?? "")}`);
      continue;
    }
    const targets = step.targets ?? [step.target];
    const parts = targets.map((t) => ({ t, r: resolveTarget(dcg, t) }));
    const bad = parts.filter((p) => !p.r.ok);
    if (bad.length) {
      failed = true;
      console.log(`  ${n}. ${red("✗")} ${step.atom} ← ${bad.map((p) => p.t).join(", ")}`);
      for (const p of bad) console.log(`      ${red(p.r.why)}`);
    } else {
      console.log(
        `  ${n}. ${green("✓")} ${step.atom.padEnd(18)} ${dim(
          parts.map((p) => `${p.t} = ${p.r.value}`).join(" · "),
        )}`,
      );
    }
    /* `dimension:` is a second target and fails the same silent way. */
    if (step.dimension) {
      const d = resolveTarget(dcg, step.dimension);
      if (!d.ok) {
        failed = true;
        console.log(`      ${red(`dimension: ${d.why}`)}`);
      }
    }
  }

  if (!only) {
    console.log(dim("\n  RUN skipped — pass a skill name to run it for real."));
    continue;
  }

  /* One real query per step. Slow on purpose: this is the half that catches
     "the atom needs a dimension", which no amount of target-checking sees. */
  console.log(dim(`\n  RUN — one real query per step, ${skill.cadence ?? "?"} grain`));
  const from = dcg.fromtime;
  const to = dcg.totime;
  const url =
    `${process.env.CONTEXT_MCP_URL}/skills/${encodeURIComponent(name)}/run` +
    `?context_graph_id=${encodeURIComponent(binding.contextGraphId)}` +
    (from ? `&fromtime=${from}` : "") +
    (to ? `&totime=${to}` : "");

  const started = Date.now();
  let report;
  try {
    const response = await fetch(url, { method: "POST" });
    report = await response.json();
  } catch (error) {
    console.log(red(`  the run failed outright — ${error.message}`));
    process.exit(1);
  }
  const seconds = ((Date.now() - started) / 1000).toFixed(1);

  for (const [i, step] of (report.steps ?? []).entries()) {
    const n = String(i + 1).padStart(2);
    const status = step.status;
    const mark = status === "ok" ? green("✓") : status === "not_implemented" ? yellow("○") : red("✗");
    console.log(`  ${n}. ${mark} ${String(status).padEnd(16)} ${dim(step.question ?? "")}`);
    if (status === "ok") {
      const reads = readingsIn(step);
      if (step.reading && !reads.includes(`${step.reading}_interpretation`)) {
        console.log(
          yellow(
            `      asks for reading '${step.reading}' but the atom wrote none — ` +
              "this step produces figures and no conclusion",
          ),
        );
      }
    } else if (status !== "not_implemented") {
      failed = true;
      const message = step.error?.message ?? step.reason ?? "no reason given";
      console.log(`      ${red(String(message).split("\n")[0])}`);
    }
  }
  const ok = (report.steps ?? []).filter((s) => s.status === "ok").length;
  console.log(dim(`\n  ${ok}/${(report.steps ?? []).length} answered in ${seconds}s`));
}

console.log(failed ? red("\nsomething is wrong — see above\n") : green("\nall checks passed\n"));
process.exit(failed ? 1 : 0);
