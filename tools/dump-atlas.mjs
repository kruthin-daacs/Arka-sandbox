#!/usr/bin/env node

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
