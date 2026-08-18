/**
 * The model's own catalogue: what can be asked, sliced and at which grain.
 *
 * Four mirror endpoints that nothing in the app reached before
 * (`/metrics`, `/metrics/{m}/dimensions`, `/metrics/{m}/grains`,
 * `/dimensions/{d}/values`), behind one GET so a client needs one round trip
 * rather than four. They are grouped because they are always wanted together:
 * "which metrics exist, and for this one, how may I cut it?"
 *
 *   GET /api/catalog                       → every metric
 *   GET /api/catalog?metric=mrr            → + its dimensions and grains
 *   GET /api/catalog?dimension=segment     → that dimension's members
 *
 * Read-only metadata, so failures are reported per-section: a metric whose grains
 * fail to load should not blank out the metric list beside it.
 */
import { NextResponse } from "next/server";

import {
  dimensionValues,
  isFailure,
  listMetrics,
  metricDimensions,
  metricGrains,
  type ApiFailure,
} from "@/lib/context/client";

/** Unwraps a call into `{value}` or `{error}` so one failure stays local. */
async function section<T>(
  work: Promise<T | ApiFailure>,
): Promise<{ value: T } | { error: string }> {
  const result = await work;
  return isFailure(result) ? { error: result.error } : { value: result };
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const metric = url.searchParams.get("metric");
  const dimension = url.searchParams.get("dimension");

  /* A dimension lookup is self-contained — no need to fetch the metric list to
     answer "what are the members of `segment`". */
  if (dimension) {
    const values = await section<string[]>(dimensionValues(dimension));
    return NextResponse.json({ dimension, values });
  }

  if (metric) {
    /* Concurrent: three independent reads, and this is on the path of a picker
       opening. */
    const [metrics, dimensions, grains] = await Promise.all([
      section(listMetrics()),
      section(metricDimensions(metric)),
      section(metricGrains(metric)),
    ]);
    return NextResponse.json({ metric, metrics, dimensions, grains });
  }

  return NextResponse.json({ metrics: await section(listMetrics()) });
}
