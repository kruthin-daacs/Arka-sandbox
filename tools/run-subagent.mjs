#!/usr/bin/env node

import { readFileSync } from "node:fs";

import { tapFlag } from "../lib/agents/workflow-agent.ts";

const name = process.argv[2] ?? "deeper-why";
const member = process.argv[3] ?? (name === "focus" ? "Mid-market" : null);
const factsPath = process.argv[4] ?? "lab/fixtures/revenue/2025-06.facts.json";


const SLOT = { "deeper-why": "flag", review: "period", focus: "member" };

const QUESTION = {
  "deeper-why":
    "Churn of 4539.6 led the period, and 51.81% of it sat in Mid-market, a segment that is 4.63% of the book.",
  review: "How did June close against May?",
  focus: `What is ${member} in this book?`,
};
const question = QUESTION[name] ?? "What happened?";

const dim = (s) => `\x1b[2m${s}\x1b[0m`;
const red = (s) => `\x1b[31m${s}\x1b[0m`;
const green = (s) => `\x1b[32m${s}\x1b[0m`;
const yellow = (s) => `\x1b[33m${s}\x1b[0m`;

const facts = JSON.parse(readFileSync(factsPath, "utf8"));

console.log(`${dim("tap    ")} slot "${SLOT[name] ?? "flag"}" on revenue -> ${name}`);
console.log(`${dim("scope  ")} ${question}`);
console.log(dim(`spawning ${name}…\n`));

const started = Date.now();
const result = await tapFlag({
  workflow: "revenue",
  contextGraphId: "local",
  slot: SLOT[name] ?? "flag",
  question,
  facts,
  focus: member ? { dimension: "segment", member } : null,
  specialist: name,
});
const seconds = ((Date.now() - started) / 1000).toFixed(1);

if ("error" in result && !("verdict" in result)) {
  console.error(red(result.error));
  process.exit(1);
}

if (result.probes.length === 0) console.log(dim("── no probes: thin specialist ──"));
else console.log(`${dim("── probes ──")}`);
for (const p of result.probes) {
  const status = p.rows === null ? red("FAILED") : green(`${p.rows.length} row(s)`);
  console.log(`  ${p.name.padEnd(16)} ${status}  ${dim(p.intent)}`);
  if (p.error) console.log(`  ${" ".repeat(16)} ${dim(p.error.slice(0, 120))}`);
}
if (result.facts.confirming_probe) {
  console.log(`  ${dim(`confirming probe chosen after the theory: ${result.facts.confirming_probe}`)}`);
}

console.log(
  `\n${dim("attempts")} ${result.attempts}   ${dim("elapsed")} ${seconds}s   ` +
    (result.renderable ? green("RENDERABLE") : red("REJECTED — would not render")),
);
for (const f of result.verdict.errors) console.log(red(`  ✗ [${f.slot}] ${f.code}: ${f.message}`));
for (const f of result.verdict.warnings) console.log(yellow(`  ! [${f.slot}] ${f.code}: ${f.message}`));

if (result.judgment) {
  console.log(`\n${dim("── judgment ──")}`);
  console.log(JSON.stringify(result.judgment, null, 2));
}

process.exit(result.renderable ? 0 : 1);
