
import { NextResponse } from "next/server";

import {
  dimensionValues,
  isFailure,
  listMetrics,
  metricDimensions,
  metricGrains,
  type ApiFailure,
} from "@/lib/context/client";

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


  if (dimension) {
    const values = await section<string[]>(dimensionValues(dimension));
    return NextResponse.json({ dimension, values });
  }

  if (metric) {

    const [metrics, dimensions, grains] = await Promise.all([
      section(listMetrics()),
      section(metricDimensions(metric)),
      section(metricGrains(metric)),
    ]);
    return NextResponse.json({ metric, metrics, dimensions, grains });
  }

  return NextResponse.json({ metrics: await section(listMetrics()) });
}
