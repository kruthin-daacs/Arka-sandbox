#!/usr/bin/env node
/**
 * Regenerate mock/*.json from ClickHouse.
 *
 *   node --env-file=.env.local tools/refresh-fixtures.mjs
 *   node --env-file=.env.local tools/refresh-fixtures.mjs --dry
 *
 * The fixtures are not hand-written sample data; they are the recorded output of
 * the very queries the app will run against the warehouse. Both this script and
 * the runtime import the SAME (sql, map) pairs from lib/queries, so a fixture
 * cannot drift from what a live query would return — which is what makes
 * developing against JSON and serving from ClickHouse produce the same screen.
 *
 * Only data-backed keys are touched. The product's semantic model and copy —
 * bands, planBeats, addableBeats, resolveBeats, threadTypes, skills, modelCells,
 * modelTags, deepen — are app-owned and left exactly as they are.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { chQuery } from "../lib/clickhouse.ts";
import { REVENUE_DATASETS, REVENUE_SUMMARY } from "../lib/queries/revenue.ts";
import { ACTIVATION_DATASETS } from "../lib/queries/activation.ts";

const dry = process.argv.includes("--dry");
const datasets = [...REVENUE_DATASETS, REVENUE_SUMMARY, ...ACTIVATION_DATASETS];

const files = new Map();
function load(file) {
  if (!files.has(file)) files.set(file, JSON.parse(readFileSync(`mock/${file}`, "utf8")));
  return files.get(file);
}

let failed = 0;
for (const d of datasets) {
  try {
    const rows = await chQuery(d.sql);
    const value = d.map(rows);
    if (value === undefined || value === null) throw new Error("mapper returned nothing");
    if (Array.isArray(value) && value.length === 0) throw new Error("mapper returned an empty array");
    load(d.file)[d.key] = value;
    const shape = Array.isArray(value) ? `${value.length} rows` : "object";
    console.log(`  ${d.file} :: ${d.key}  <- ${rows.length} row(s) from ClickHouse, ${shape}`);
  } catch (err) {
    failed++;
    console.error(`  FAILED ${d.file} :: ${d.key} — ${err.message}`);
  }
}

/* The bar scale is computed from the data at render time, so storing it would
   only give a stale number the chance to disagree with the bars above it. */
for (const [, json] of files) {
  delete json.bridgeScale;
  delete json.reviewBridgeScale;
}

if (failed) {
  console.error(`\n${failed} dataset(s) failed — nothing written.`);
  process.exit(1);
}
if (dry) {
  console.log("\n--dry: no files written");
  for (const [file, json] of files) {
    console.log(`\n===== ${file}`);
    console.log(JSON.stringify(json, null, 2).slice(0, 1800));
  }
} else {
  for (const [file, json] of files) {
    writeFileSync(`mock/${file}`, JSON.stringify(json, null, 2) + "\n");
    console.log(`  wrote mock/${file}`);
  }
}
