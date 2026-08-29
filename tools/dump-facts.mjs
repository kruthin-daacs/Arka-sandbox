#!/usr/bin/env node

import { getDecision, isFailure, listDecisions } from "../lib/context/client.ts";
import { assembleRevenueFacts } from "../lib/facts/revenue.ts";
import { spaceSlug } from "../lib/context/graph.ts";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

// `--write` saves the payload to lab/fixtures/<space>/<period>.facts.json,
// named after the period the facts actually resolved to, so a re-capture never
// silently overwrites a fixture for a different window.
const args = process.argv.slice(2);
const write = args.includes("--write");
const wanted = args.find((a) => !a.startsWith("--")) ?? "revenue_engine";

const decisions = await listDecisions();
if (isFailure(decisions)) {
  console.error(`could not list decisions: ${decisions.error}`);
  process.exit(1);
}


let facts = null;
for (const summary of decisions) {
  const graph = await getDecision(summary.context_graph_id);
  if (isFailure(graph)) continue;
  const dcg = graph.dcg_config ?? graph;
  if (spaceSlug(dcg.space_name ?? "") !== spaceSlug(wanted)) continue;

  facts = await assembleRevenueFacts(graph);
  facts._source = {
    context_graph_id: summary.context_graph_id,
    generated_from: "live context graph + warehouse",
  };
  break;
}

if (!facts) {
  console.error(`no finalized context graph found for space "${wanted}"`);
  process.exit(1);
}

const payload = JSON.stringify(facts, null, 2);

if (!write) {
  console.log(payload);
} else {
  const dir = join("lab", "fixtures", spaceSlug(wanted).replace(/_engine$/, ""));
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `${facts.period.current}.facts.json`);
  const existed = existsSync(file);
  writeFileSync(file, `${payload}\n`);
  console.error(`${existed ? "overwrote" : "wrote"} ${file}`);
  console.error(
    `  period ${facts.period.prior} → ${facts.period.current} · ${facts.gaps.length} gap(s)`,
  );
  if (!existed) {
    console.error(
      `  bench pairs this with lab/expected/.../${facts.period.current}.judgment.json,\n` +
        `  or any judgment naming it in "_facts".`,
    );
  }
}
