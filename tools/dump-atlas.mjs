#!/usr/bin/env node
/**
 * One-off: snapshot the live Atlas bands to lib/context/fixtures/atlas.json.
 *
 * Atlas is deliberately NOT read live (see lib/data.ts) — it renders this
 * fixture so the map does not reshuffle every time a graph's figures or the
 * warehouse's reachability changes. Re-run this by hand when the workspace's
 * decision scopes actually change and the frozen map should move on purpose.
 *
 *   node --env-file=.env.local tools/dump-atlas.mjs
 */
import { writeFileSync } from "node:fs";
import { composeAtlas } from "../lib/context/compose.ts";
import { isFailure } from "../lib/context/client.ts";
import { isMiss, resolveWorkflows } from "../lib/context/workflows.ts";

const resolved = await resolveWorkflows();
if (isFailure(resolved)) {
  console.error(`could not resolve workflows: ${resolved.error}`);
  process.exit(1);
}

const bound = {};
for (const [wf, binding] of Object.entries(resolved.bindings)) {
  if (!isMiss(binding)) bound[wf] = binding.contextGraphId;
}

const atlas = await composeAtlas(bound);
if (atlas.provenance.source === "unavailable") {
  console.error(`atlas came back unavailable: ${atlas.provenance.note}`);
  process.exit(1);
}

writeFileSync(
  new URL("../lib/context/fixtures/atlas.json", import.meta.url),
  JSON.stringify(atlas.value, null, 2) + "\n",
);
console.log(`wrote ${atlas.value.length} band(s)`);
