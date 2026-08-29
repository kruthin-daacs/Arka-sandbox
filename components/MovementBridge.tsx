"use client";

import { Insight } from "da-insight-sdk";

import { s } from "@/lib/css";
import { ChartTypes } from "@/lib/insight/kinds";
import type { BridgeStep } from "@/lib/types";

// da-insight-sdk 1.1.0 added a WATERFALL chart, so this no longer hand-draws
// one. Its buildBridge() diffs CONSECUTIVE rows — it was written for a single
// metric across periods — while this chart bridges different metrics into one
// total (opening ARR, then each mover, then closing). Feeding it the RUNNING
// TOTAL after each mover makes those consecutive diffs come out as the movers
// themselves, which is the same chart by a different route. The SDK appends its
// own closing bar, so the Closing step is dropped here rather than sent twice.
function toRunningTotals(steps: BridgeStep[] | undefined, label: string) {
  if (!Array.isArray(steps)) return [];
  const opening = steps.find((step) => step.kind === "full");
  if (!opening) return [];

  // adaptBridge stores magnitudes and carries the sign in `kind`.
  const signed = (step: BridgeStep) =>
    step.kind === "neg" ? -step.val : step.kind === "flat" ? 0 : step.val;

  const movers = steps.filter((step) => step.kind !== "full");

  let running = opening.val;
  const rows: Record<string, string | number>[] = [{ date: "Opening", [label]: running }];
  for (const mover of movers) {
    running += signed(mover);
    rows.push({ date: mover.name, [label]: Math.round(running * 100) / 100 });
  }
  return rows;
}

export function MovementBridge({
  steps = [],
  gap,
  metricKey,
  metricLabel,
  metricUnit,
}: {
  steps?: BridgeStep[];
  /** Why there are no steps, from adaptBridge. Null when the bridge drew. */
  gap?: string | null;
  metricKey: string;
  metricLabel: string;
  metricUnit?: string | null;
}) {
  // The SDK needs an opening and at least one mover to have a bridge at all.
  const data = toRunningTotals(steps, metricLabel);
  if (data.length < 2) {
    return (
      <div
        style={s`font-size:13px;color:var(--ink-2);line-height:1.5;background:var(--sunk);border:1px dashed var(--border-3);border-radius:10px;padding:11px 13px`}
      >
        <strong>No movement bridge this period.</strong>{" "}
        {gap ?? "It needs an opening figure and at least one mover that declares which way is good."}{" "}
        This is not a flat month — the bridge is withheld rather than drawn from figures that
        do not add up.
      </div>
    );
  }

  return (
    <div style={s`height:242px;width:100%;min-width:460px`}>
      <Insight
        type={ChartTypes.WATERFALL}
        metrics={[
          {
            metricKey,
            metricLabel,
            ...(metricUnit ? { metricUnit } : {}),
          },
        ]}
        data={data}
        options={{ hideCard: true, hideTitle: true }}
      />
    </div>
  );
}
