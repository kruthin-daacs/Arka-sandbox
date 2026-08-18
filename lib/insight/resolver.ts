"use client";

/**
 * The bridge between da-insight-sdk's charts and Arka's intelligence layer.
 *
 * `<Insight>` takes a `dataResolver` and calls it with the payload it built for
 * whichever chart type it is drawing. All this does is post that payload to
 * /api/insight, which translates it for the mirror and normalizes what comes
 * back. Keeping the translation server-side means the SDK stays unaware of the
 * mirror, and the mirror's URL stays out of the bundle.
 *
 * It resolves rather than rejects on failure. Every chart in the SDK reads an
 * empty `data` array as "nothing to draw", which is the honest rendering of a
 * compute failure — and a rejected promise inside the SDK's own resolver map is
 * swallowed anyway, so throwing would only lose the reason.
 *
 * TYPES ARE MIRRORED, NOT IMPORTED. da-insight-sdk's index.d.ts exports only
 * `Insight`, `ChartTypes` and the `TimeGrain*` enums — every interface
 * (IDataResolver, IEntry, IMetric) stays internal to the package, so there is
 * nothing to import. These are narrow local copies of the shapes this app
 * actually passes; they will not track a change in the SDK, so they are worth
 * re-checking against dist/components/Insight.d.ts when the SDK is upgraded.
 */

/**
 * Mirror of the SDK's IEntry: a chart row, keyed by metric label.
 *
 * Only the index signature is declared. The SDK's own IEntry also names `date`,
 * `fromtime` and `totime` as optional strings alongside a `string | number`
 * index — a combination this app's `strict` build rejects (an optional property
 * is `string | undefined`, which the index type excludes) even though the SDK's
 * looser build accepts it. Those three keys are still the conventional ones the
 * charts read; they are simply covered by the index rather than named.
 */
export interface InsightEntry {
  [key: string]: string | number;
}

/** Mirror of the SDK's IMetric. */
export interface InsightMetric {
  metricKey: string;
  metricLabel: string;
  metricUnit?: string;
}

/** Mirror of the SDK's IDataResolverResponse, plus the failure reason. */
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
