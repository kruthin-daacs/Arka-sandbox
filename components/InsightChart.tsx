"use client";

import { Insight } from "da-insight-sdk";
import { useCallback, useState } from "react";

import { s } from "@/lib/css";
import { ChartTypes, grainFor } from "@/lib/insight/kinds";
import { insightResolver, type InsightMetric } from "@/lib/insight/resolver";
import { windowEndingAt } from "@/lib/insight/window";

export { ChartTypes };

/**
 * Every chart on a screen goes through here, and this is the only place that
 * knows da-insight-sdk exists.
 *
 * The SDK now does the rendering AND the payload building: it picks the
 * `insight_type` per chart type, shapes the rows its charts expect, and calls the
 * `dataResolver` below. That resolver is the whole adapter — it posts to
 * /api/insight, which translates for the mirror.
 *
 * Until 2026-08-17 the renderer here was ours, because the SDK could not run
 * under React 19 at all. That was a one-line bug in the SDK's rollup config
 * (`react/jsx-runtime` was not in `external`, so a React 18 JSX runtime got
 * inlined); lib/insight/kinds.ts records the diagnosis. The custom TrendChart and
 * RankingChart it needed are deleted — nothing here should be rebuilt by hand
 * again for a chart the SDK already has.
 *
 * TWO THINGS ARE STILL DELIBERATELY OURS, both narrow:
 *   1. The window — see windowEndingAt. The SDK counts back from today; a context
 *      graph is composed for a declared window.
 *   2. The error state — the SDK renders any failure as "No data". Conflating
 *      "could not compute" with "computed, and it is empty" is exactly the kind of
 *      plausible stand-in this app refuses to draw, so a resolver failure is
 *      surfaced instead of the chart.
 */
export function InsightChart({
  type,
  metrics,
  cadence,
  timeRange,
  height = 160,
  sliceBy,
  anchorTo,
  windowFrom,
}: {
  type: ChartTypes;
  metrics: InsightMetric[];
  cadence: string | null;
  /** History to draw, in days — divided by the grain to get a period count. */
  timeRange: number;
  height?: number | string;
  /** The dimension to break down by. Required for RANKING. */
  sliceBy?: string | null;
  /** Start of the declared window. Used as-is for RANKING — see below. */
  windowFrom?: string | null;
  /**
   * ISO date the series should end on — pass the workflow's declared `totime`
   * so the last point lands on the same period as the figure beside it.
   */
  anchorTo?: string | null;
}) {
  const metric = metrics[0];
  const isRanking = type === ChartTypes.RANKING;
  const grain = grainFor(cadence);

  /* Null, not "", so a cleared failure is distinguishable from a failure whose
     reason the endpoint did not give. */
  const [failure, setFailure] = useState<string | null>(null);

  const resolve = useCallback(
    async (request: { payload: object; insight_type: string }) => {
      /**
       * A breakdown by dimension answers "who contributed THIS period", so it
       * takes the declared window verbatim: spanning `timeRange` days would
       * aggregate twelve months into one bar and disagree with the single period
       * named in the heading above it. Time series still want the span.
       */
      const window =
        isRanking && windowFrom && anchorTo
          ? { fromtime: windowFrom, totime: anchorTo }
          : windowEndingAt(grain, timeRange, anchorTo ?? null);

      const result = await insightResolver({
        insight_type: request.insight_type,
        payload: { ...request.payload, ...window },
      });

      /* Compared before setting so a resolved chart does not re-render on every
         refetch that fails the same way. */
      setFailure((current) => {
        const next = result.error ?? null;
        return current === next ? current : next;
      });

      return { data: result.data, interpretation: result.interpretation };
    },
    [isRanking, windowFrom, anchorTo, grain, timeRange],
  );

  if (!metric) return null;
  /* RANKING with no dimension has nothing to rank by — the SDK would ask the
     mirror to break down by `undefined`. */
  if (isRanking && !sliceBy) return null;

  if (failure) {
    return (
      <div
        style={s`font-size:13px;color:var(--ink-2);line-height:1.5;background:var(--sunk);border:1px dashed var(--border-3);border-radius:10px;padding:11px 13px`}
      >
        <span style={s`font-weight:600;color:var(--ink)`}>
          {metric.metricLabel} could not be computed.
        </span>{" "}
        {failure}
      </div>
    );
  }

  const px = typeof height === "number" ? `${height}px` : height;

  return (
    /* The SDK's charts fill their container, and `hideCard` drops its own card
       chrome so the screen's card is the only one. Height therefore has to come
       from here or the chart collapses to nothing. */
    <div style={s`height:${px};width:100%`}>
      <Insight
        type={type}
        metrics={metrics}
        timeGrain={grain}
        timeRange={timeRange}
        /* How RANKING learns its dimension: the SDK reads
           filters[metricKey].showDimensionContributionIn. */
        filters={
          isRanking && sliceBy
            ? { [metric.metricKey]: { showDimensionContributionIn: sliceBy } }
            : {}
        }
        options={{ hideCard: true, hideTitle: true }}
        dataResolver={resolve}
      />
    </div>
  );
}
