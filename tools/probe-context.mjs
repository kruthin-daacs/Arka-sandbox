#!/usr/bin/env node
/**
 * Show what the intelligence layer is actually answering right now.
 *
 *   node --env-file=.env.local tools/probe-context.mjs
 *
 * This is the diagnostic that says WHY a screen looks the way it does. Every
 * section prints its provenance, so "the funnel is recorded, not live" is one
 * command away rather than a guess — which matters because the two failure
 * modes look identical on screen and have completely different fixes:
 * a graph miss needs a context graph authored, a compute failure needs the
 * warehouse reachable.
 */
import { composeContext } from "../lib/context/compose.ts";
import { contextConfigured, workspaceId } from "../lib/context/client.ts";

const dim = (s) => `\x1b[2m${s}\x1b[0m`;
const bold = (s) => `\x1b[1m${s}\x1b[0m`;
const tag = (p) =>
  p.source === "graph"
    ? "\x1b[32mgraph\x1b[0m"
    : p.source === "compute"
      ? "\x1b[36mcompute\x1b[0m"
      : "\x1b[33munavailable\x1b[0m";

if (!contextConfigured()) {
  console.error("Not configured. Set CONTEXT_MCP_URL and CONTEXT_WORKSPACE_ID in .env.local.");
  process.exit(1);
}

console.log(`\nworkspace ${bold(workspaceId())} via ${process.env.CONTEXT_MCP_URL}\n`);

const payload = await composeContext();

for (const wf of ["revenue", "activation"]) {
  const c = payload.workflows[wf];
  console.log(`${bold(wf.toUpperCase())}  [${tag(c.provenance)}]`);
  if (c.miss) {
    console.log(`  ${dim("unmodelled:")} ${c.miss}\n`);
    continue;
  }
  console.log(
    `  space ${c.spaceName} · ${c.cadence} · ${c.window?.fromtime} → ${c.window?.totime} · ${c.contextGraphId}`,
  );
  if (c.goal) {
    console.log(`  goal        ${c.goal.label} = ${bold(c.goal.value)}` +
      (c.goal.target !== null ? ` (target ${c.goal.target})` : dim(" (no target set)")));
  }
  for (const d of c.drivers) console.log(`  driver      ${d.label} = ${d.val}`);
  for (const g of c.guardrails) console.log(`  guardrail   ${g.label} = ${g.val}`);
  for (const f of c.funnels) {
    const overall = f.overall === null ? "—" : `${(f.overall * 100).toFixed(1)}%`;
    console.log(`  funnel ${f.key} ${dim(`overall ${overall}`)}`);
    for (const s of f.steps) {
      const rate = s.rate === null ? "    " : `${(s.rate * 100).toFixed(0)}%`.padStart(4);
      const exp = s.expectedRate === null ? "" : dim(` vs ${(s.expectedRate * 100).toFixed(0)}% expected`);
      const flag = s.rate !== null && s.expectedRate !== null && s.rate < s.expectedRate ? " \x1b[31m◂ under\x1b[0m" : "";
      console.log(
        `      ${String(s.value ?? "—").padStart(6)}  ${rate}  ${s.name.padEnd(22)}${exp}${flag}`,
      );
    }
  }
  console.log(`  slices      ${c.slices.join(", ") || dim("none")}`);
  console.log(`  reads       ${c.usedMetrics.length} metrics\n`);
}

for (const wf of ["revenue", "activation"]) {
  const m = payload.model[wf];
  const scopes = Object.entries(m.metricsByScope);
  if (!scopes.length) continue;
  const used = scopes.flatMap(([, ms]) => ms).filter((x) => x.used).length;
  const total = scopes.flatMap(([, ms]) => ms).length;
  console.log(
    `${bold("MODEL")} (${wf})  [${tag(m.provenance)}]  ${used}/${total} metrics used · scopes: ${scopes
      .map(([s, ms]) => `${s} (${ms.length})`)
      .join(", ")}`,
  );
}

console.log(`\n${bold("SKILLS")}  [${tag(payload.skills.provenance)}]`);
for (const s of payload.skills.value) {
  console.log(`  ${s.skillName.padEnd(10)} ${s.title} — ${s.cadence}, ${s.stepCount} steps`);
  console.log(`  ${" ".repeat(10)} ${dim(s.reading ?? "")}`);
}
if (payload.skills.provenance.note) console.log(`  ${dim(payload.skills.provenance.note)}`);

console.log(`\nanyLive: ${payload.anyLive}\n`);
