/**
 * The one HTTP surface da-insight-sdk's charts read through.
 *
 * The SDK's `<Insight>` is a client component and resolves its own data, so it
 * needs a same-origin endpoint it can fetch. `lib/context/client.ts` is
 * server-only by design (the mirror has no auth and its URL must never reach a
 * bundle), so this route is the boundary: the SDK asks here, this asks the
 * mirror.
 *
 * It also NORMALIZES the response, which is the real work. The SDK derives every
 * chart's x-axis from `fromtime`/`totime` on each row:
 *
 *     e.date = shortenDate(e.fromtime, e.totime, timeGrain)
 *
 * `summary` answers with exactly that shape, but `trend`, `xmr` and
 * `comparison` answer with a single `period` timestamp instead. Passed through
 * untouched, every row of a trend collapses to one bucket (`shortenDate` of
 * undefined is the empty string, so every row keys the same) and the SDK's sort
 * on `fromtime` compares NaN. So `period` is expanded into the window it
 * stands for, using the grain that was asked for.
 */
import { NextResponse } from "next/server";

import { isFailure, runInsight, type MetricQuery } from "@/lib/context/client";

/** What the SDK's IDataResolver sends. */
interface SdkRequest {
  insight_type?: string;
  payload?: {
    fromtime?: string;
    totime?: string;
    metric_name?: string;
    metrics?: string[];
    timegrain?: string;
    dimensions?: string[];
    /** The SDK's dimension filters. Unsupported downstream — see below. */
    filters?: { key: string; value: string }[];
  };
}

type Row = Record<string, unknown>;

/** Last calendar day of `period`'s month, as an ISO date. */
function endOfMonth(period: Date): Date {
  return new Date(Date.UTC(period.getUTCFullYear(), period.getUTCMonth() + 1, 0));
}

const iso = (d: Date) => d.toISOString().slice(0, 10);

/**
 * Give a `period`-shaped row the `fromtime`/`totime` the SDK needs.
 *
 * The window a period stands for is decided by the grain it was computed at —
 * a monthly point covers its whole month, a weekly one the following six days.
 * Rows that already carry a window are left exactly as they are.
 */
function normalizeRows(rows: Row[], timegrain: string | undefined): Row[] {
  return rows.map((row) => {
    if (row.fromtime || !row.period) return row;

    /* Parsed as UTC from the date part alone. The backend sends a bare local
       timestamp ("2025-04-01T00:00:00"), which `new Date` reads in the server's
       own zone — east of UTC that lands the previous day once formatted back,
       so a monthly point would be labelled with the wrong month. */
    const [datePart] = String(row.period).split("T");
    const start = new Date(`${datePart}T00:00:00Z`);
    if (Number.isNaN(start.getTime())) return row;

    let end: Date;
    switch ((timegrain ?? "month").toLowerCase()) {
      case "day":
        end = start;
        break;
      case "week":
        end = new Date(start.getTime() + 6 * 24 * 60 * 60 * 1000);
        break;
      case "quarter":
        end = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 3, 0));
        break;
      default:
        end = endOfMonth(start);
    }
    return { ...row, fromtime: iso(start), totime: iso(end) };
  });
}

/**
 * Turn a dimension breakdown from long rows into the wide rows the SDK reads.
 *
 * The mirror answers a `contributor` query in long form — one row per dimension
 * value, naming the dimension and the metric as columns:
 *
 *     [{ segment: "SMB", mrr: 657.28 }, { segment: "Enterprise", mrr: 34415.35 }]
 *
 * Every SDK consumer of `contributor` instead expects the dimension VALUES to be
 * the column names:
 *
 *     [{ SMB: 657.28, Enterprise: 34415.35 }]
 *
 * Its ranking resolver walks `Object.keys(data[0])` and treats each key as a
 * segment, skipping only `fromtime`/`totime`. Handed the long shape it produced
 * two bogus segments named "segment" and "mrr" — the first `NaN%` because "SMB"
 * is not a number. Its Mixed chart is the same story: with a split dimension the
 * series dataKeys ARE the dimension values.
 *
 * Grouped by window rather than flattened, so a breakdown over time keeps one row
 * per period and a single-period breakdown collapses to the one row ranking wants.
 * Anything not shaped as expected is returned untouched — better an unpivoted
 * chart than a silently wrong one.
 */
function pivotByDimension(
  rows: Row[],
  dimension: string,
  metric: string | undefined,
): Row[] {
  if (!metric || rows.length === 0) return rows;
  if (!(dimension in rows[0]) || !(metric in rows[0])) return rows;

  const groups = new Map<string, Row>();
  for (const row of rows) {
    const label = String(row[dimension] ?? "");
    if (!label) continue;

    const key = String(row.fromtime ?? row.period ?? "");
    let bucket = groups.get(key);
    if (!bucket) {
      bucket = {};
      /* Carried through so the SDK can still derive an x-axis; a single-period
         breakdown simply has none to carry. */
      if (row.fromtime) bucket.fromtime = row.fromtime;
      if (row.totime) bucket.totime = row.totime;
      groups.set(key, bucket);
    }

    const value = Number(row[metric]);
    bucket[label] = Number.isFinite(value) ? value : 0;
  }

  return groups.size > 0 ? [...groups.values()] : rows;
}

export async function POST(request: Request) {
  let body: SdkRequest;
  try {
    body = (await request.json()) as SdkRequest;
  } catch {
    return NextResponse.json({ error: "body must be JSON" }, { status: 400 });
  }

  const { insight_type: insightType, payload } = body;
  if (!insightType) {
    return NextResponse.json({ error: "insight_type is required" }, { status: 400 });
  }
  if (!payload?.fromtime || !payload?.totime) {
    return NextResponse.json(
      { error: "payload.fromtime and payload.totime are required" },
      { status: 400 },
    );
  }

  /* NOTE: payload.filters is deliberately dropped. The mirror's
     InsightQueryRequest has no filters field at all, so a dimension filter the
     SDK sends cannot be honoured — and quietly grouping by the filtered
     dimension instead would answer a different question than the one asked.
     Charts here are rendered unfiltered until the mirror carries filters. */
  /* The SDK builds `dimensions` positionally and can hand over a hole — its
     ranking resolver sends `[filters[key]?.showDimensionContributionIn]`, which
     is `[undefined]` when no dimension was configured. That array still has
     length 1, so it would reach a backend that requires exactly one REAL
     dimension for contributor/ranking and fail validation. Drop the holes. */
  const dimensions = (payload.dimensions ?? []).filter(
    (d): d is string => typeof d === "string" && d.length > 0,
  );

  const query: MetricQuery = {
    insight_type: insightType,
    from_time: payload.fromtime,
    to_time: payload.totime,
    timegrain: payload.timegrain ?? "month",
    ...(payload.metric_name ? { metric: payload.metric_name } : {}),
    ...(payload.metrics?.length ? { metrics: payload.metrics } : {}),
    ...(dimensions.length ? { dimensions } : {}),
  };

  const result = await runInsight(query);

  /* Never throws and never 500s: a chart that cannot be computed has to render
     its own empty state, and the SDK reads an empty `data` array as exactly
     that. The reason rides along so the caller can surface it. */
  if (isFailure(result)) {
    return NextResponse.json(
      { data: [], error: result.error, ...(result.hint ? { hint: result.hint } : {}) },
      { status: 200 },
    );
  }

  const raw = result as { data?: unknown; interpretation?: unknown };
  const rows = Array.isArray(raw.data) ? (raw.data as Row[]) : [];

  const normalized = normalizeRows(rows, query.timegrain);
  /* Only a single-dimension breakdown can be pivoted — with two dimensions there
     is no one column to promote, and the SDK has no chart that asks for it. */
  const shaped =
    insightType === "contributor" && dimensions.length === 1
      ? pivotByDimension(normalized, dimensions[0], payload.metric_name)
      : normalized;

  return NextResponse.json({
    data: shaped,
    ...(typeof raw.interpretation === "string"
      ? { interpretation: raw.interpretation }
      : {}),
  });
}
