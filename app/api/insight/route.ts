
import { NextResponse } from "next/server";

import { isFailure, runInsight, type MetricQuery } from "@/lib/context/client";

interface SdkRequest {
  insight_type?: string;
  payload?: {
    fromtime?: string;
    totime?: string;
    metric_name?: string;
    metrics?: string[];
    expected_rates?: (number | null)[];
    context_graph_id?: string;
    funnel_name?: string;
    timegrain?: string;
    dimensions?: string[];
    filters?: { key: string; value: string }[];
  };
}

type Row = Record<string, unknown>;

function endOfMonth(period: Date): Date {
  return new Date(Date.UTC(period.getUTCFullYear(), period.getUTCMonth() + 1, 0));
}

const iso = (d: Date) => d.toISOString().slice(0, 10);


function normalizeRows(rows: Row[], timegrain: string | undefined): Row[] {
  return rows.map((row) => {
    if (row.fromtime || !row.period) return row;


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
    ...(payload.expected_rates?.length ? { expected_rates: payload.expected_rates } : {}),
    ...(payload.context_graph_id ? { context_graph_id: payload.context_graph_id } : {}),
    ...(payload.funnel_name ? { funnel_name: payload.funnel_name } : {}),
    ...(dimensions.length ? { dimensions } : {}),
  };

  const result = await runInsight(query);


  if (isFailure(result)) {
    return NextResponse.json(
      { data: [], error: result.error, ...(result.hint ? { hint: result.hint } : {}) },
      { status: 200 },
    );
  }

  const raw = result as { data?: unknown; interpretation?: unknown };
  const rows = Array.isArray(raw.data) ? (raw.data as Row[]) : [];

  const normalized = normalizeRows(rows, query.timegrain);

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
