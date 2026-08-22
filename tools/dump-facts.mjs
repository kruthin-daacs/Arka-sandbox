#!/usr/bin/env node

import { getDecision, isFailure, listDecisions } from "../lib/context/client.ts";
import { assembleRevenueFacts } from "../lib/facts/revenue.ts";

const wanted = process.argv[2] ?? "revenue_engine";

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
  if ((dcg.space_name ?? "") !== wanted) continue;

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

console.log(JSON.stringify(facts, null, 2));
