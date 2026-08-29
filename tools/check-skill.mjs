#!/usr/bin/env node

import { getDecision, getSkill, isFailure, listSkills } from "../lib/context/client.ts";
import { resolveWorkflows, isMiss } from "../lib/context/workflows.ts";

const bold = (s) => `\x1b[1m${s}\x1b[0m`;
const dim = (s) => `\x1b[2m${s}\x1b[0m`;
const green = (s) => `\x1b[32m${s}\x1b[0m`;
const yellow = (s) => `\x1b[33m${s}\x1b[0m`;
const red = (s) => `\x1b[31m${s}\x1b[0m`;

const WORKFLOWS = ["revenue", "activation"];


// Mirrors lib/context/compose.ts. The service names skills after the model
// SHAPE (bridge_* for revenue, funnel_* for activation), not the workflow.
const WORKFLOW_SHAPE = { revenue: "bridge", activation: "funnel" };

function resolveSkillFor(workflow, available) {
  const shape = WORKFLOW_SHAPE[workflow];
  for (const name of [workflow, `${shape}_review`, `${shape}_operate`, "review"]) {
    if (name && available.has(name)) return name;
  }
  return null;
}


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


console.log(bold("\nWhich skill each workflow runs"));
const graphs = {};
for (const wf of WORKFLOWS) {
  const binding = resolvedWorkflows.bindings[wf];
  const skill = resolveSkillFor(wf, available);
  if (isMiss(binding)) {
    console.log(`  ${wf.padEnd(11)} ${yellow("no graph")}  ${dim(binding.reason)}`);
    continue;
  }
  if (!skill) {
    failed = true;
    console.log(
      `  ${wf.padEnd(11)} ${red("no skill")}  ${dim(
        `nothing in the catalogue (${[...available].join(", ")}) matches ${wf} or ${WORKFLOW_SHAPE[wf]}_*`,
      )}`,
    );
    continue;
  }
  graphs[wf] = binding;
  const header = listed.find((s) => s.skill_name === skill);
  // A shape-matched name (bridge_* for revenue) IS this workflow's own skill —
  // the service names them by shape. Only a bare legacy name is a real fallback.
  const own = skill === wf || skill?.startsWith(`${WORKFLOW_SHAPE[wf]}_`);
  console.log(
    `  ${wf.padEnd(11)} → ${(skill ?? "none").padEnd(10)} ${dim(`"${header?.name ?? "?"}"`)}` +
      (own ? green("  its own") : yellow("  fallback")),
  );
  if (!own && skill) {
    console.log(
      dim(
        `              ${wf} resolves to no skill of its own or of its shape ` +
          `(${WORKFLOW_SHAPE[wf]}_*), so it borrows ${skill}.`,
      ),
    );
  }
}


for (const summary of listed) {
  const name = summary.skill_name;
  if (only && name !== only) continue;

  const skill = await getSkill(name);
  if (isFailure(skill)) {
    console.log(`\n${bold(name)} ${red("could not be read")} ${dim(skill.error)}`);
    failed = true;
    continue;
  }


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


  console.log(dim(`\n  RUN — one real query per step, ${skill.cadence ?? "?"} grain`));
  const from = dcg.fromtime;
  const to = dcg.totime;
  const base = (process.env.CONTEXT_MCP_URL ?? "https://ci.dataactions.ai").replace(/\/+$/, "");
  const url =
    `${base}/skills/${encodeURIComponent(name)}/run` +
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
