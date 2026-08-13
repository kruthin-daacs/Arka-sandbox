#!/usr/bin/env node
/**
 * Query ClickHouse from the shell, reading credentials out of .env.local so no
 * secret ever appears in a command line or a transcript.
 *
 *   node tools/ch.mjs "SELECT 1"              -> TSV with a header
 *   node tools/ch.mjs --json "SELECT 1"       -> JSON rows
 *   echo "SELECT 1" | node tools/ch.mjs       -> SQL on stdin, for long queries
 *
 * Read-only by construction: anything that is not a SELECT/WITH/SHOW/DESCRIBE
 * is refused here, so a typo in a generated query cannot mutate the warehouse.
 */
import { readFileSync } from "node:fs";

function env() {
  const out = {};
  for (const line of readFileSync(".env.local", "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/);
    if (m) out[m[1]] = m[2];
  }
  const missing = ["CLICKHOUSE_URL", "CLICKHOUSE_USER", "CLICKHOUSE_DATABASE"]
    .filter((k) => !out[k]);
  /* .env.local has been overwritten with .env.example's placeholder once
     already; a DNS error 30s later is a poor way to find that out. */
  if ((out.CLICKHOUSE_URL ?? "").includes("your-clickhouse-host")) {
    console.error("CLICKHOUSE_URL in .env.local is still the placeholder host");
    process.exit(2);
  }
  if (missing.length) {
    console.error("missing in .env.local: " + missing.join(", "));
    process.exit(2);
  }
  return out;
}

const args = process.argv.slice(2);
const asJson = args.includes("--json");
let sql = args.filter((a) => a !== "--json").join(" ").trim();
if (!sql) sql = readFileSync(0, "utf8").trim();
if (!/^\s*(select|with|show|describe|desc|explain)\b/i.test(sql)) {
  console.error("refused: only read queries are allowed through this helper");
  process.exit(2);
}

const e = env();
const fmt = asJson ? "JSON" : "TSVWithNames";
const url = `${e.CLICKHOUSE_URL}/?database=${encodeURIComponent(e.CLICKHOUSE_DATABASE)}`;
const res = await fetch(url, {
  method: "POST",
  headers: {
    "X-ClickHouse-User": e.CLICKHOUSE_USER,
    "X-ClickHouse-Key": e.CLICKHOUSE_PASSWORD ?? "",
    "Content-Type": "text/plain; charset=utf-8",
  },
  body: `${sql}\nFORMAT ${fmt}`,
  signal: AbortSignal.timeout(120000),
});
const text = await res.text();
if (!res.ok) {
  console.error(text.slice(0, 1200));
  process.exit(1);
}
process.stdout.write(text);
