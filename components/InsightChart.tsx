"use client";

import { Insight } from "da-insight-sdk";
import { useCallback, useState } from "react";

import { s } from "@/lib/css";
import { ChartTypes, grainFor } from "@/lib/insight/kinds";
import { insightResolver, type InsightMetric } from "@/lib/insight/resolver";
import { windowEndingAt } from "@/lib/insight/window";

export { ChartTypes };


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
  timeRange: number;
  height?: number | string;
  sliceBy?: string | null;
  windowFrom?: string | null;

  anchorTo?: string | null;
}) {
  const metric = metrics[0];
  const isRanking = type === ChartTypes.RANKING;
  const grain = grainFor(cadence);


  const [failure, setFailure] = useState<string | null>(null);

  const resolve = useCallback(
    async (request: { payload: object; insight_type: string }) => {

      const window =
        isRanking && windowFrom && anchorTo
          ? { fromtime: windowFrom, totime: anchorTo }
          : windowEndingAt(grain, timeRange, anchorTo ?? null);

      const result = await insightResolver({
        insight_type: request.insight_type,
        payload: { ...request.payload, ...window },
      });


      setFailure((current) => {
        const next = result.error ?? null;
        return current === next ? current : next;
      });

      return { data: result.data, interpretation: result.interpretation };
    },
    [isRanking, windowFrom, anchorTo, grain, timeRange],
  );

  if (!metric) return null;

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

    <div style={s`height:${px};width:100%`}>
      <Insight
        type={type}
        metrics={metrics}
        timeGrain={grain}
        timeRange={timeRange}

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
