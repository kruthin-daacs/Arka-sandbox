#!/usr/bin/env node
/**
 * Emit the REAL FACTS for a workflow, from the live graph and warehouse.
 *
 *   node --env-file=.env.local tools/dump-facts.mjs [space_name] > out.json
 *
 * The PM's revenue.facts.example.json is an assumed shape carrying prototype
 * numbers. This writes the same shape with this workspace's actual values, so the
 * judgment skill can be developed against what the engine really answers rather
 * than against illustrative figures.
 *
 * Read the `gaps` array first: it lists every field the graph could not fill and
 * why. Those are the fields the skill must not rely on yet.
 */
import { getDecision, isFailure, listDecisions } from "../lib/context/client.ts";
import { assembleRevenueFacts } from "../lib/facts/revenue.ts";

const wanted = process.argv[2] ?? "revenue_engine";

const decisions = await listDecisions();
if (isFailure(decisions)) {
  console.error(`could not list decisions: ${decisions.error}`);
  process.exit(1);
}

/* The summary rows do not carry space_name (it is null on this workspace), so
   each graph has to be fetched to find out which space it belongs to. */
let facts = null;
for (const summary of decisions) {
  const graph = await getDecision(summary.context_graph_id);
  if (isFailure(graph)) continue;
  const dcg = graph.dcg_config ?? graph;
  if ((dcg.space_name ?? "") !== wanted) continue;
  /* The whole graph, not just dcg_config: the assembler needs both faces —
     declarations for targets/directions, context_data for computed values. */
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
