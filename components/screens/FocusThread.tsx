"use client";

import { s } from "@/lib/css";
import { cadenceFor, goalFor, slicesFor, windowFor } from "@/lib/data";
import { useApp } from "@/lib/store";
import { Block } from "@/components/Block";
import { BuildStatus } from "@/components/BuildStatus";
import { ChartTypes, InsightChart } from "@/components/InsightChart";
import { SkillReading } from "@/components/SkillReading";

export function FocusThread() {
  const app = useApp();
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
        <span style={s`font-size:13px;color:var(--ink-2)`}>
          {win ? `${win.fromtime} → ${win.totime}` : "no window declared"}
        </span>
      </div>

      <div style={s`margin-top:16px`}>
        <BuildStatus />
      </div>

      <div style={s`display:flex;flex-direction:column;gap:12px`}>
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
          <SkillReading expect="the slice" />
        </Block>
      </div>
    </div>
  );
}
