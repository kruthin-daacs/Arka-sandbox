"use client";


export interface InsightEntry {
  [key: string]: string | number;
}

export interface InsightMetric {
  metricKey: string;
  metricLabel: string;
  metricUnit?: string;
}

export interface ResolverResult {
  data: InsightEntry[];
  query?: string;
  interpretation?: string;
  error?: string;
  hint?: string;
}

export async function insightResolver({
  payload,
  insight_type,
}: {
  payload: object;
  insight_type: string;
}): Promise<ResolverResult> {
  let response: Response;
  try {
    response = await fetch("/api/insight", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ payload, insight_type }),
      cache: "no-store",
    });
  } catch (error) {
    return { data: [], error: (error as Error).message };
  }

  if (!response.ok) {
    return { data: [], error: `the insight endpoint answered ${response.status}` };
  }

  try {
    return (await response.json()) as ResolverResult;
  } catch {
    return { data: [], error: "the insight endpoint returned a non-JSON body" };
  }
}
