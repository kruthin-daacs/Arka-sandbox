/**
 * The one place the app talks to ClickHouse.
 *
 * Deliberately dependency-free: ClickHouse's HTTP interface plus fetch is all
 * this needs, and it keeps the same module usable from the fixture generator
 * (plain node) as from a route handler.
 *
 * Server-only. The credentials are read from unprefixed env vars so they can
 * never be inlined into client bundles, and the guard below turns a mistaken
 * client import into an immediate error rather than a leaked password.
 */
const URL_ = process.env.CLICKHOUSE_URL ?? "";
const USER = process.env.CLICKHOUSE_USER ?? "";
const PASSWORD = process.env.CLICKHOUSE_PASSWORD ?? "";
const DATABASE = process.env.CLICKHOUSE_DATABASE ?? "";

export const isClickHouseConfigured = Boolean(URL_ && USER && DATABASE);

/**
 * Rows come back as objects keyed by column name. Numeric columns arrive as
 * JS numbers because every query casts to Float64/UInt* — ClickHouse would
 * otherwise send Int64 as a string to survive JSON, and silent string maths is
 * how a dashboard starts concatenating instead of adding.
 */
export async function chQuery<T = Record<string, unknown>>(sql: string): Promise<T[]> {
  if (typeof window !== "undefined") {
    throw new Error("lib/clickhouse.ts is server-only and must not run in the browser");
  }
  if (!isClickHouseConfigured) {
    throw new Error("ClickHouse is not configured (CLICKHOUSE_URL / _USER / _DATABASE)");
  }

  const res = await fetch(`${URL_}/?database=${encodeURIComponent(DATABASE)}`, {
    method: "POST",
    headers: {
      "X-ClickHouse-User": USER,
      "X-ClickHouse-Key": PASSWORD,
      "Content-Type": "text/plain; charset=utf-8",
    },
    body: `${sql}\nFORMAT JSON`,
    signal: AbortSignal.timeout(60_000),
    cache: "no-store",
  });

  const text = await res.text();
  if (!res.ok) throw new Error(`ClickHouse ${res.status}: ${text.slice(0, 500)}`);
  return (JSON.parse(text).data ?? []) as T[];
}

/** Convenience for the many queries that return exactly one row. */
export async function chQueryOne<T = Record<string, unknown>>(sql: string): Promise<T> {
  const rows = await chQuery<T>(sql);
  if (!rows.length) throw new Error("query returned no rows");
  return rows[0];
}
