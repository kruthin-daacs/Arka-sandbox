"use client";

import { s } from "@/lib/css";
import { cadenceFor, goalFor, slicesFor, windowFor } from "@/lib/data";
import { useApp } from "@/lib/store";
import { Block } from "@/components/Block";
import { BuildStatus } from "@/components/BuildStatus";
import { ChartTypes, InsightChart } from "@/components/InsightChart";
import { SkillReading } from "@/components/SkillReading";

/** Screen 4 — a slice's share of the whole book, not its own book. */
export function FocusThread() {
  const app = useApp();
  /* A focus is always pulled out of the Revenue book — see `onOpenFocus`. */
  const goal = goalFor("revenue");
  const cadence = cadenceFor("revenue");
  const slice = slicesFor("revenue")[0] ?? null;
  const win = windowFor("revenue");
  const backLabel =
    app.focusReturn === "surface" ? "← Back to live view" : "← Back to review";

  return (
    <div
      style={s`max-width:940px;margin:0 auto;padding:20px 26px 90px;animation:vFade .4s ease both`}
    >
      {/* way-back (one level up: to the Review it was pulled from) */}
      <div
        style={s`display:flex;align-items:center;gap:12px;margin-bottom:16px`}
      >
        <button
          onClick={app.onBackToReview}
          style={s`display:flex;align-items:center;gap:8px;background:none;border:none;color:var(--accent);font-weight:600;font-size:14px;cursor:pointer`}
        >
          {backLabel}
        </button>
        <span style={s`color:var(--border-3)`}>|</span>
        {/* Was "thread · segment = SMB" — a slice member picked in the markup.
            The dimension is the graph's; which member is being read is a choice
            no source here has made, so only the dimension is named. */}
        <span style={s`font-size:13px;color:var(--ink-2)`}>
          thread{slice ? ` · by ${slice}` : ""}
        </span>
      </div>

      <div
        style={s`display:flex;align-items:baseline;gap:12px;margin-bottom:4px;flex-wrap:wrap`}
      >
        <h2 style={s`font-size:19px;font-weight:800;letter-spacing:-.03em`}>
          {goal ? goal.label : "Focus"}
          {slice ? ` · by ${slice}` : ""}
        </h2>
        {/* Was "SMB · August". The window is the graph's declared one. */}
        <span style={s`font-size:13px;color:var(--ink-2)`}>
          {win ? `${win.fromtime} → ${win.totime}` : "no window declared"}
        </span>
      </div>

      <div style={s`margin-top:16px`}>
        <BuildStatus />
      </div>

      <div style={s`display:flex;flex-direction:column;gap:12px`}>
        {/*
         * WHAT USED TO BE HERE, and why it is gone.
         *
         * Five hand-written rows carrying literals — "93.9%", "83.4%",
         * "$0.09M" — plus prose about how SMB over-indexed on churn. As with the
         * review, none of it was computed and none of it rendered: focus rows
         * come from `deriveFocusRows`, which returns an empty array because a
         * focus thread is a `contributor` / `dimension_decomposition` read over
         * a dimension, and that is a warehouse query.
         *
         * That query is now answerable, so the breakdown below is real. What is
         * still missing is the reading of it.
         */}
        {goal && slice ? (
          <Block
            id="focus-contrib"
            title={`${goal.label} by ${slice}`}
            style={s`background:var(--surface);border:1px solid var(--border);border-radius:14px;padding:16px 18px`}
          >
            <div
              style={s`font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:var(--ink-2);margin-bottom:10px`}
            >
              How does each {slice} contribute?
            </div>
            <InsightChart
              type={ChartTypes.RANKING}
              cadence={cadence}
                anchorTo={win?.totime ?? null}
                windowFrom={win?.fromtime ?? null}
              timeRange={365}
              height="240px"
              sliceBy={slice}
              metrics={[
                {
                  metricKey: goal.name,
                  metricLabel: goal.label,
                  ...(goal.unit ? { metricUnit: goal.unit } : {}),
                },
              ]}
            />
          </Block>
        ) : (
          <Block
            id="focus-empty"
            title="Nothing to break down"
            style={s`background:var(--sunk);border:1px dashed var(--border-3);border-radius:14px;padding:16px 18px`}
          >
            <div style={s`font-size:14px;color:var(--ink-2);line-height:1.55`}>
              This workflow declares no goal or no dimension to slice it by, so
              there is no share of the book to read.
            </div>
          </Block>
        )}

        <Block
          id="focus-read"
          title="What it means"
          style={s`background:var(--sunk);border:1px dashed var(--border-3);border-radius:14px;padding:16px 18px`}
        >
          {/* A Focus has no declared skill in the service's library, so this
              reliably reports that rather than a generic "not composed" —
              see skillForKind in lib/data.ts. */}
          <SkillReading expect="the slice" />
        </Block>
      </div>
    </div>
  );
}
