"use client";

import { s } from "@/lib/css";
import {
  deriveActReviewFunnel,
  deriveActReviewReveal,
  deriveWorkflowChrome,
} from "@/lib/derive";
import { cadenceFor, goalFor, slicesFor, windowFor } from "@/lib/data";
import { useApp } from "@/lib/store";
import { Block } from "@/components/Block";
import { BuildStatus } from "@/components/BuildStatus";
import { Skeleton } from "@/components/Skeleton";
import { FunnelTracks } from "@/components/FunnelTracks";
import { ChartTypes, InsightChart } from "@/components/InsightChart";
import { ReviewBeats } from "@/components/ReviewBeats";
import { SkillReading } from "@/components/SkillReading";


export function ReviewThread() {
  const app = useApp();
  const wf = deriveWorkflowChrome(app.workflow);

  return (
    <div
      style={s`max-width:940px;margin:0 auto;padding:20px 26px 90px;animation:vFade .4s ease both`}
    >
      <div
        style={s`display:flex;align-items:center;gap:12px;margin-bottom:16px`}
      >
        <button
          onClick={app.onBackToLive}
          style={s`display:flex;align-items:center;gap:8px;background:none;border:none;color:var(--accent);font-weight:600;font-size:14px;cursor:pointer`}
        >
          ← Back to live view
        </button>
        <span style={s`color:var(--border-3)`}>|</span>
        <span style={s`font-size:13px;color:var(--ink-2)`}>
          {wf.reviewCrumb}
        </span>
      </div>

      <div
        style={s`display:flex;align-items:baseline;gap:12px;margin-bottom:4px;flex-wrap:wrap`}
      >
        <h2 style={s`font-size:19px;font-weight:800;letter-spacing:-.03em`}>
          {wf.reviewTitle}
        </h2>
        <span style={s`font-size:13px;color:var(--ink-2)`}>{wf.reviewSub}</span>
      </div>

      <div style={s`margin-top:16px`}>
        <BuildStatus />
      </div>

      {wf.isActivation ? <ActivationReview /> : <RevenueReview />}
    </div>
  );
}


function RevenueReview() {
  const goal = goalFor("revenue");
  const cadence = cadenceFor("revenue");
  const win = windowFor("revenue");

  return (
    <div style={s`display:flex;flex-direction:column;gap:12px`}>
      {goal && (
        <Block
          id="rev-series"
          title={`${goal.label} over time`}
          style={s`background:var(--surface);border:1px solid var(--border);border-radius:14px;padding:16px 18px`}
        >
          <div
            style={s`font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:var(--ink-2);margin-bottom:10px`}
          >
            {goal.label} — the year into this period
          </div>
          <InsightChart
            type={ChartTypes.LINE}
            cadence={cadence}
            anchorTo={win?.totime ?? null}
            windowFrom={win?.fromtime ?? null}
            timeRange={365}
            height="170px"
            metrics={[
              {
                metricKey: goal.name,
                metricLabel: goal.label,
                ...(goal.unit ? { metricUnit: goal.unit } : {}),
              },
            ]}
          />
        </Block>
      )}

      <ReviewBeats />

      <Block
        id="rev-read"
        title="What it means"
        style={s`background:var(--sunk);border:1px dashed var(--border-3);border-radius:14px;padding:16px 18px`}
      >
        <SkillReading expect="the month" />
      </Block>
    </div>
  );
}


function ActivationReview() {
  const app = useApp();
  const funnel = deriveActReviewFunnel();
  const reveal = deriveActReviewReveal(app.reveal);
  const goal = goalFor("activation");
  const cadence = cadenceFor("activation");
  const slice = slicesFor("activation")[0] ?? null;
  const win = windowFor("activation");
  const card = (i: number) =>
    s`background:var(--surface);border:1px solid var(--border);border-radius:14px;padding:16px 18px;animation:${reveal[i].anim}`;
  const beat = s`font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:var(--ink-2);margin-bottom:10px`;


  return (
    <div style={s`display:flex;flex-direction:column;gap:12px`}>
      {!reveal[0].shown && <Skeleton shape="row" />}
      {reveal[0].shown && (
        <Block id="act-landed" title="Where activation landed" style={card(0)}>
          <div style={beat}>
            Where did {goal ? goal.label.toLowerCase() : "the goal"} land?
          </div>
          {goal ? (
            <>
              <div
                style={s`display:flex;align-items:baseline;gap:16px;flex-wrap:wrap`}
              >
                <span
                  className="num"
                  style={s`font-size:30px;font-weight:600;letter-spacing:-.02em`}
                >
                  {goal.value}
                </span>
                <span style={s`font-size:13px;color:var(--ink-2)`}>
                  {goal.target !== null
                    ? `target ${goal.target}`
                    : "no target declared"}
                </span>
              </div>
              <div style={s`margin-top:12px`}>
                <InsightChart
                  type={ChartTypes.LINE}
                  cadence={cadence}
                anchorTo={win?.totime ?? null}
                windowFrom={win?.fromtime ?? null}
                  timeRange={180}
                  height="170px"
                  metrics={[
                    {
                      metricKey: goal.name,
                      metricLabel: goal.label,
                      ...(goal.unit ? { metricUnit: goal.unit } : {}),
                    },
                  ]}
                />
              </div>
            </>
          ) : (
            <div style={s`font-size:14px;color:var(--ink-2)`}>
              This workflow declares no goal, so there is nothing to account for.
            </div>
          )}
        </Block>
      )}

      {!reveal[1].shown && <Skeleton shape="row" />}
      {reveal[1].shown && (
        <Block id="act-moved" title="Which step moved" style={card(1)}>
          <div style={beat}>Which step moved — on which track?</div>
          <FunnelTracks tracks={funnel} deltas />
        </Block>
      )}

      {!reveal[2].shown && <Skeleton shape="row" />}
      {reveal[2].shown && goal && slice && (
        <Block id="act-who" title="Who moved it" style={card(2)}>
          <div style={beat}>Who contributed, by {slice}?</div>
          <InsightChart
            type={ChartTypes.RANKING}
            cadence={cadence}
                anchorTo={win?.totime ?? null}
                windowFrom={win?.fromtime ?? null}
            timeRange={180}
            height="200px"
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
      )}

      {!reveal[3].shown && <Skeleton shape="row" />}
      {reveal[3].shown && (
        <Block
          id="act-read"
          title="What it means"
          style={s`background:var(--sunk);border:1px dashed var(--border-3);border-radius:14px;padding:16px 18px;animation:${reveal[3].anim}`}
        >
          <SkillReading expect="the window" />
        </Block>
      )}
    </div>
  );
}
