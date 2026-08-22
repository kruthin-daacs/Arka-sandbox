#!/usr/bin/env node

import { readFileSync } from "node:fs";

function env() {
  const out = {};
  for (const line of readFileSync(".env.local", "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/);
    if (m) out[m[1]] = m[2];
  }
  const missing = ["CLICKHOUSE_URL", "CLICKHOUSE_USER", "CLICKHOUSE_DATABASE"]
    .filter((k) => !out[k]);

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
