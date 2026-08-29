"use client";

import { Fragment, type ReactNode } from "react";

import { s } from "@/lib/css";
import {
  IS_COPILOT,
  deriveSegmentLegend,
  deriveActFunnel,
  deriveActGuardrails,
  deriveActWorklist,
  deriveBuild,
  deriveGuardrails,
  deriveModelCells,
  deriveSurfaceItems,
  deriveWorkflowChrome,
  deriveWorklist,
} from "@/lib/derive";
import { DEFER, bridgeFor, bridgeGapFor, cadenceFor, goalFor, windowFor } from "@/lib/data";
import { useApp } from "@/lib/store";
import { RUNNABLE_WORKFLOWS } from "@/lib/types";
import type { PlanBeat } from "@/lib/types";
import { Block } from "@/components/Block";
import { BuildStatus } from "@/components/BuildStatus";
import { Skeleton } from "@/components/Skeleton";
import { Crafted } from "@/components/Crafted";
import { FunnelTracks } from "@/components/FunnelTracks";
import { ChartTypes, InsightChart } from "@/components/InsightChart";
import { MovementBridge } from "@/components/MovementBridge";
import { MoverComposition } from "@/components/MoverComposition";
import { JudgedReading } from "@/components/JudgedReading";
import { SdkGap } from "@/components/SdkGap";


function SurfaceBeatCard({
  beat,
  anim,
}: {
  beat: PlanBeat;
  anim: string;
}) {
  return (
    <Block
      id={`beat:${beat.q}`}
      title={beat.q}
      style={s`background:var(--surface);border:1px solid var(--border);border-radius:14px;padding:16px 18px;box-shadow:var(--shadow-sm);animation:${anim}`}
    >
      <div style={s`font-weight:700;font-size:14px;letter-spacing:-.01em;margin-bottom:8px`}>
        {beat.q}
      </div>
      <div style={s`display:flex;gap:7px;flex-wrap:wrap;align-items:center;font-size:13px`}>
        <span style={s`color:var(--accent)`}>reads {beat.reads || "the context graph"}</span>
        <span style={s`color:var(--border-3)`}>→</span>
        <span style={s`color:var(--pos)`}>{beat.builds || "adds a surface read"}</span>
        {beat.atom && (
          <span
            style={s`font-size:11px;color:var(--accent);background:var(--accent-bg);border:1px solid var(--accent-bd);border-radius:6px;padding:1px 7px`}
          >
            {beat.atom}
          </span>
        )}
      </div>
    </Block>
  );
}


export function Surface() {
  const app = useApp();
  const wf = deriveWorkflowChrome(app.workflow);
  const modelCells = deriveModelCells();

  const modelBtnBg = app.modelView ? "var(--ink)" : "var(--surface)";
  const modelBtnFg = app.modelView ? "var(--surface)" : "var(--ink)";
  const modelBtnBd = app.modelView ? "var(--ink)" : "var(--border)";


  const modelOpen = app.modelView && wf.showModelBtn;


  const judgedOpen = app.judgedView && RUNNABLE_WORKFLOWS.includes(app.workflow);
  const blocksOpen = !modelOpen && !judgedOpen;
  const judgedBtnBg = judgedOpen ? "var(--ink)" : "var(--surface)";
  const judgedBtnFg = judgedOpen ? "var(--surface)" : "var(--ink)";
  const judgedBtnBd = judgedOpen ? "var(--ink)" : "var(--border)";

  return (
    <div
      style={s`max-width:1160px;margin:0 auto;padding:20px 26px 90px;animation:vFade .4s ease both`}
    >
      <div
        style={s`display:flex;align-items:center;gap:12px;margin-bottom:18px`}
      >
        <button
          onClick={app.onGotoAtlas}
          style={s`display:flex;align-items:center;gap:7px;background:var(--surface);border:1px solid var(--accent-bd);border-radius:8px;padding:7px 12px;color:var(--accent);font-weight:600;font-size:13px;cursor:pointer`}
        >
          ⌂ Atlas
        </button>
        <div style={s`display:flex;align-items:center;gap:8px`}>
          <span style={s`color:var(--ink-2);font-size:14px`}>
            {wf.crumbTop}
          </span>
          <span style={s`color:var(--border)`}>›</span>
          <span style={s`font-weight:700;font-size:14px;letter-spacing:-.01em`}>
            {wf.name}
          </span>
        </div>
        {RUNNABLE_WORKFLOWS.includes(app.workflow) && (
          <button
            onClick={app.toggleJudged}
            title="The recipe-ordered reading, judged and validated"
            style={s`margin-left:auto;display:flex;align-items:center;gap:7px;background:${judgedBtnBg};border:1px solid ${judgedBtnBd};border-radius:8px;padding:7px 12px;color:${judgedBtnFg};font-weight:600;font-size:13px;cursor:pointer`}
          >
            ◈ Judged reading
          </button>
        )}
        {wf.showModelBtn && (
          <button
            onClick={app.toggleModel}
            style={s`display:flex;align-items:center;gap:7px;background:${modelBtnBg};border:1px solid ${modelBtnBd};border-radius:8px;padding:7px 12px;color:${modelBtnFg};font-weight:600;font-size:13px;cursor:pointer`}
          >
            ⊞ Model view
          </button>
        )}
      </div>

      {app.surfaceGuide && (
        <div
          style={s`display:flex;align-items:center;gap:14px;background:var(--accent-wash);border:1px solid var(--accent-bd);border-left:2px solid var(--accent);border-radius:13px;padding:14px 16px;margin-bottom:18px;animation:vFade .35s ease both`}
        >
          <div style={s`flex:1;min-width:0`}>
            <div style={s`font-size:14px;font-weight:700;color:var(--ink)`}>
              This is your {wf.name}. Start with a look at {wf.nowNoun}.
            </div>
            <div style={s`font-size:13px;color:var(--ink-2);margin-top:2px`}>
              Arka builds it for you — you can start anything else from ＋ New
              any time.
            </div>
          </div>
          <button
            onClick={app.onOpenReview}
            style={s`flex-shrink:0;display:flex;align-items:center;gap:7px;background:var(--accent);color:var(--surface);border:none;border-radius:10px;padding:9px 15px;font-weight:700;font-size:13px;cursor:pointer`}
          >
            Try a Review of {wf.nowSub} <span style={s`font-size:14px`}>→</span>
          </button>
          <button
            onClick={app.onDismissGuide}
            style={s`flex-shrink:0;background:none;border:none;color:var(--ink-2);font-size:19px;cursor:pointer`}
          >
            ×
          </button>
        </div>
      )}

      {modelOpen && (
        <div style={s`animation:vFade .3s ease both`}>
          <div
            style={s`font-size:11px;letter-spacing:.16em;color:var(--ink-2);text-transform:uppercase;margin-bottom:10px`}
          >
            The model behind this surface
          </div>
          <div
            style={s`display:grid;grid-template-columns:repeat(2,1fr);gap:10px`}
          >
            {modelCells.map((c) => (
              <div
                key={c.k}
                style={s`background:var(--surface);border:1px solid var(--border);border-radius:12px;padding:14px 16px;grid-column:${c.span}`}
              >
                <div
                  style={s`font-size:11px;letter-spacing:.1em;color:var(--ink-2);text-transform:uppercase;margin-bottom:6px`}
                >
                  {c.k}
                </div>
                <div style={s`font-size:14px;color:var(--ink);font-weight:500`}>
                  {c.v}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {blocksOpen && <BuildStatus />}

      {judgedOpen && (
        <JudgedReading
          workflow={app.workflow}
          order={app.beatOrder[`surface:${app.workflow}`]}
        />
      )}

      {blocksOpen &&
        (wf.isActivation ? <ActivationSurface /> : <RevenueSurface />)}
    </div>
  );
}


function RevenueSurface() {
  const app = useApp();
  const guardrails = deriveGuardrails();
  const bridge = bridgeFor("revenue");
  const bridgeGap = bridgeGapFor("revenue");
  const goal = goalFor("revenue");
  const cadence = cadenceFor("revenue");
  const win = windowFor("revenue");
  const { worklist, openCount, hasWork, worklistEmpty, worklistUnassessed } = deriveWorklist(
    app.rows,
    app.menuFor,
    app.demoSteady,
  );
  const steady = app.demoSteady;


  const surfaceItems = deriveSurfaceItems("revenue", app.beatOrder["surface:revenue"]);
  const build = deriveBuild("surface", "revenue", app.reveal, app.beatOrder["surface:revenue"]);

  const BLOCKS: Record<string, (anim: string) => ReactNode> = {
    goal: (anim) => (
<Block
            id="goal"
            title="Recurring revenue"
            style={s`background:var(--surface);border:1px solid var(--border);border-radius:14px;padding:18px 20px;box-shadow:var(--shadow-sm);animation:${anim}`}
          >
            <div
              style={s`display:flex;align-items:baseline;justify-content:space-between;gap:12px;flex-wrap:wrap`}
            >
              <div>
                <div
                  style={s`font-size:11px;letter-spacing:.14em;color:var(--ink-2);text-transform:uppercase;margin-bottom:6px`}
                >
                  {goal ? goal.label : "Goal"}
                </div>
                {goal ? (
                  <div style={s`display:flex;align-items:baseline;gap:14px`}>
                    <span
                      className="num"
                      style={s`font-size:30px;font-weight:600;letter-spacing:-.02em`}
                    >
                      {goal.value}
                    </span>
                    <span style={s`font-size:14px;color:var(--ink-2)`}>
                      {goal.target !== null ? (
                        <>
                          target{" "}
                          <span style={s`color:var(--ink);font-weight:600`}>
                            {goal.targetValue ?? goal.target}
                          </span>
                        </>
                      ) : (
                        "no target declared"
                      )}
                    </span>
                  </div>
                ) : (
                  <div style={s`font-size:14px;color:var(--ink-2)`}>
                    No goal is declared for this workflow.
                  </div>
                )}
              </div>
            </div>

            {goal && (
              <div style={s`margin-top:14px`}>
                <InsightChart
                  type={ChartTypes.LINE}
                  cadence={cadence}
                anchorTo={win?.totime ?? null}
                windowFrom={win?.fromtime ?? null}
                  timeRange={180}
                  height="150px"
                  metrics={[
                    {
                      metricKey: goal.name,
                      metricLabel: goal.label,
                      ...(goal.unit ? { metricUnit: goal.unit } : {}),
                    },
                  ]}
                />
              </div>
            )}

            <div style={s`margin-top:15px`}>
              <SdkGap
                label="static stat, not a series"
                reason="da-insight-sdk's BIGNUMBER requires a timeGrain and resolves its chart config asynchronously, even when data is passed in directly. A guardrail is a point-in-time figure read off the finalized context graph, not a time series, so it has no honest timeGrain to give — and turning a synchronous chip into an async card would add a loading state to a value that is already in hand."
              />
            </div>
            <div style={s`display:flex;gap:8px;flex-wrap:wrap`}>
              {guardrails.map((g) => (
                <div
                  key={g.key}
                  style={s`display:flex;align-items:center;gap:8px;background:${g.bg};border:1px solid ${g.bd};border-radius:9px;padding:7px 11px`}
                >
                  <span
                    style={s`width:8px;height:8px;border-radius:50%;background:${g.dot}`}
                  />
                  <span
                    style={s`font-size:13px;color:var(--ink-2);font-weight:500`}
                  >
                    {g.label}
                  </span>
                  <span
                    className="num"
                    style={s`font-size:13px;font-weight:600;color:${g.valFg}`}
                  >
                    {g.val}
                  </span>
                </div>
              ))}
            </div>

            {app.promoted.goal && (
              <div
                style={s`margin-top:13px;border-top:1px dashed var(--border);padding-top:11px;animation:flash 1.2s ease both`}
              >
                <div
                  style={s`display:flex;align-items:center;gap:7px;margin-bottom:4px`}
                >
                  <span
                    style={s`font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:var(--accent);background:var(--accent-bg);border:1px solid var(--accent-bd);border-radius:6px;padding:2px 7px`}
                  >
                    kept · your view
                  </span>
                </div>
                <div style={s`font-size:13px;color:var(--ink-2)`}>
                  {app.promoted.goal}
                </div>
              </div>
            )}
          </Block>
    ),
	    movement: (anim) => (
	<Block
            id="movement"
            title="What's moving · this month"
            style={s`background:var(--sunk);border:1px solid var(--border);border-radius:14px;padding:16px 18px;animation:${anim}`}
          >
            <div
              style={s`display:flex;align-items:center;gap:9px;margin-bottom:13px`}
            >
              <span
                style={s`font-weight:700;font-size:14px;letter-spacing:-.01em`}
              >
                What&apos;s moving
              </span>
            </div>
            {steady ? (
              <div
                style={s`display:flex;align-items:center;gap:10px;background:var(--surface);border:1px dashed var(--border-3);border-radius:10px;padding:14px 15px;color:var(--ink-2);font-size:13px`}
              >
                <span
                  style={s`width:8px;height:8px;border-radius:50%;background:var(--ink-3);flex-shrink:0`}
                />
                No material movement this period — every driver within its
                normal range.
              </div>
            ) : (
              <>
                <MovementBridge
                  steps={bridge}
                  gap={bridgeGap}
                  metricKey={goal?.name ?? "goal"}
                  metricLabel={goal?.label ?? "Goal"}
                  metricUnit={goal?.unit ?? null}
                />

                <div
                  style={s`display:flex;gap:14px;flex-wrap:wrap;font-size:11px;color:var(--ink-2);margin-top:8px`}
                >
                  {deriveSegmentLegend(app.workflow).map((l) => (
                    <span
                      key={l.label}
                      style={s`display:flex;align-items:center;gap:5px`}
                    >
                      <span
                        style={s`width:9px;height:9px;border-radius:2px;background:${l.fill}`}
                      />
                      {l.label}
                    </span>
                  ))}
                </div>

                <MoverComposition wf="revenue" />
              </>
            )}
	          </Block>
	    ),
	    worklist: (anim) => (
        <Block
          id="worklist"
          title="Needs you today"
          style={s`display:flex;flex-direction:column;gap:0;background:var(--surface);border:1px solid var(--border);border-top:2px solid var(--neg-dot);border-radius:14px;overflow:visible;animation:${anim}`}
        >
          <div
            style={s`padding:15px 17px 12px;border-bottom:1px solid var(--border-2)`}
          >
            <div style={s`display:flex;align-items:center;gap:8px`}>
              <span
                style={s`font-weight:800;font-size:14px;letter-spacing:-.02em`}
              >
                Needs you today
              </span>
              {hasWork && (
                <span
                  className="num"
                  style={s`font-size:13px;color:var(--surface);background:var(--neg-dot);border-radius:20px;padding:1px 8px;font-weight:600`}
                >
                  {openCount}
                </span>
              )}
            </div>
          </div>

          {worklistEmpty && (
            <div style={s`padding:24px 17px;text-align:center`}>
              <div
                style={s`width:34px;height:34px;border-radius:50%;background:var(--pos-bg);border:1px solid var(--pos-bd);display:flex;align-items:center;justify-content:center;margin:0 auto 10px;color:var(--pos);font-size:16px`}
              >
                ✓
              </div>
              <div
                style={s`font-size:13px;font-weight:700;color:var(--ink);margin-bottom:3px`}
              >
                Nothing needs you today
              </div>
              <div
                style={s`font-size:13px;color:var(--ink-2);line-height:1.45`}
              >
                You&apos;re all caught up.
              </div>
            </div>
          )}

          {worklistUnassessed && (
            <div style={s`padding:20px 17px`}>
              <div
                style={s`width:34px;height:34px;border-radius:50%;background:var(--fill);border:1px dashed var(--border-3);display:flex;align-items:center;justify-content:center;margin-bottom:10px;color:var(--ink-3);font-size:15px`}
              >
                ?
              </div>
              <div
                style={s`font-size:13px;font-weight:700;color:var(--ink);margin-bottom:4px`}
              >
                Worklist — under development
              </div>
              <div
                style={s`font-size:13px;color:var(--ink-2);line-height:1.5`}
              >
                {worklistUnassessed}
              </div>
            </div>
          )}

          {worklist.map((w) => (
            <div
              key={w.id}
              style={s`position:relative;padding:13px 16px;border-bottom:1px solid var(--fill);background:${w.rowBg};opacity:${w.rowOpacity};animation:${w.rowAnim}`}
            >
              <div style={s`display:flex;align-items:flex-start;gap:10px`}>
                <span
                  style={s`width:9px;height:9px;border-radius:50%;background:${w.dot};margin-top:5px;flex-shrink:0`}
                />
                <div style={s`flex:1;min-width:0`}>
                  <div style={s`display:flex;align-items:center;gap:8px`}>
                    <span
                      style={s`font-weight:700;font-size:14px;letter-spacing:-.01em`}
                    >
                      {w.name}
                    </span>
                    <span
                      style={s`font-size:11px;letter-spacing:.05em;text-transform:uppercase;color:${w.sevFg};background:${w.sevBg};border-radius:5px;padding:1px 6px`}
                    >
                      {w.sevLabel}
                    </span>
                  </div>
                  <div
                    style={s`font-size:13px;color:var(--ink-2);margin-top:3px;line-height:1.45`}
                  >
                    {w.why}
                  </div>

                  {w.resolved && (
                    <div
                      style={s`font-size:13px;color:${w.done ? "var(--pos)" : "var(--ink-2)"};margin-top:7px`}
                    >
                      {w.done ? "✓" : "·"} {w.doneLabel}
                    </div>
                  )}

                  {w.actionable && (
                    <div
                      style={s`display:flex;align-items:center;gap:8px;margin-top:10px`}
                    >
                      <button
                        onClick={() => app.onRowAct(w.id)}
                        style={s`background:var(--ink);color:var(--surface);border:none;border-radius:8px;padding:7px 13px;font-weight:600;font-size:13px;cursor:pointer`}
                      >
                        {w.verb}
                      </button>
                      <div style={s`position:relative`}>
                        <button
                          onClick={() => app.onToggleMenu(w.id)}
                          style={s`background:var(--surface);border:1px solid var(--border);border-radius:8px;padding:7px 10px;color:var(--ink-2);font-size:14px;line-height:1;cursor:pointer`}
                        >
                          ⋯
                        </button>
                        {w.menuOpen && (
                          <div
                            style={s`position:absolute;top:36px;left:0;z-index:20;background:var(--surface);border:1px solid var(--border);border-radius:10px;box-shadow:var(--shadow-lg);padding:5px;min-width:150px;animation:panelIn .16s ease both`}
                          >
                            {DEFER.map((d) => (
                              <button
                                key={d.kind}
                                className="hov-row"
                                onClick={() => app.onRowDefer(w.id, d.kind)}
                                style={s`display:block;width:100%;text-align:left;background:none;border:none;border-radius:7px;padding:8px 10px;font-size:13px;color:var(--ink);cursor:pointer`}
                              >
                                {d.label}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          ))}
        </Block>
	    ),
	  };

	  return (
	    <div style={s`display:flex;flex-direction:column;gap:14px;max-width:920px`}>
	        <div style={s`display:flex;align-items:baseline;gap:10px`}>
	          <span style={s`font-weight:800;font-size:19px;letter-spacing:-.02em`}>
	            Now
          </span>
          <span style={s`font-size:13px;color:var(--ink-2)`}>this month</span>
          <button
            onClick={app.onOpenSurfacePlan}
            style={s`margin-left:auto;font-size:12px;font-weight:600;color:var(--ink-2);background:var(--surface);border:1px solid var(--border);border-radius:8px;padding:5px 10px;cursor:pointer`}
          >
            ⇅ order
          </button>
        </div>

        {steady && !build.at(0).shown && <Skeleton shape="read" />}
        {steady && build.at(0).shown && (
          <Block
            id="steady"
            title="All steady · this month"
            style={s`background:var(--surface);border:1px solid var(--border);border-left:3px solid var(--pos-dot);border-radius:13px;padding:16px 18px;box-shadow:var(--shadow-sm);animation:${build.at(0).anim}`}
          >
            <div
              style={s`display:flex;align-items:center;gap:8px;margin-bottom:7px`}
            >
              <span
                style={s`width:9px;height:9px;border-radius:50%;background:var(--pos-dot)`}
              />
              <span
                style={s`font-size:11px;letter-spacing:.12em;text-transform:uppercase;color:var(--pos);font-weight:600`}
              >
                All steady
              </span>
            </div>
            <div
              style={s`font-size:19px;font-weight:700;letter-spacing:-.02em;line-height:1.25;margin-bottom:5px`}
            >
              <Crafted>Nothing is on the worklist for this period.</Crafted>
            </div>
          </Block>
        )}

        {IS_COPILOT && !steady && !build.at(0).shown && (
          <Skeleton shape="read" />
        )}
        {IS_COPILOT && !steady && build.at(0).shown && (
          <Block
            id="lead"
            title="Needs a look · retention"
            style={s`background:var(--surface);border:1px solid var(--border);border-left:3px solid var(--caution-dot);border-radius:13px;padding:16px 18px;box-shadow:var(--shadow-sm);animation:${build.at(0).anim}`}
          >
            <div
              style={s`display:flex;align-items:center;gap:8px;margin-bottom:7px`}
            >
              <span
                style={s`width:9px;height:9px;border-radius:50%;background:var(--border-3)`}
              />
              <span
                style={s`font-size:11px;letter-spacing:.12em;text-transform:uppercase;color:var(--ink-2);font-weight:600`}
              >
                Not composed
              </span>
            </div>
            <div
              style={s`font-size:14px;color:var(--ink-2);line-height:1.5;margin-bottom:13px`}
            >
              You are looking at the blocks view. The composed reading — this
              workflow&apos;s skill run over its window, judged and validated —
              is behind <strong>◈ Judged reading</strong> above. The figures
              below are the same period&apos;s facts, shown without that reading
              over them.
            </div>
            <button
              onClick={app.onOpenReview}
              style={s`display:flex;align-items:center;gap:8px;background:var(--surface);border:1px solid var(--accent-bd);border-radius:8px;padding:8px 14px;color:var(--accent);font-weight:600;font-size:13px;cursor:pointer`}
            >
              Review the month <span style={s`font-size:13px`}>→</span>
            </button>
          </Block>
        )}

	        {surfaceItems.map((item, i) => {
	          const slot = build.at(i + 1);
	          if (!slot.shown) {
	            const shape =
                item.kind === "block" && item.id === "goal"
                  ? "metric"
                  : item.kind === "block" && item.id === "worklist"
                    ? "rows"
                    : "chart";
	            return <Skeleton key={item.id} shape={shape} />;
	          }
	          return (
              <Fragment key={item.id}>
                {item.kind === "block"
                  ? BLOCKS[item.id]?.(slot.anim)
                  : <SurfaceBeatCard beat={item.beat} anim={slot.anim} />}
              </Fragment>
            );
	        })}
	    </div>
	  );
	}


function ActivationSurface() {
  const app = useApp();
  const guardrails = deriveActGuardrails();
  const funnel = deriveActFunnel();
  const worklist = deriveActWorklist();
  const build = deriveBuild("surface", "activation", app.reveal, app.beatOrder["surface:activation"]);
  const goal = goalFor("activation");
  const cadence = cadenceFor("activation");
  const win = windowFor("activation");
  const surfaceItems = deriveSurfaceItems("activation", app.beatOrder["surface:activation"]);

  const BLOCKS: Record<string, (anim: string) => ReactNode> = {
    goal: (anim) => (
        <Block
          id="act-rate"
          title="Activation rate · this week"
          style={s`background:var(--surface);border:1px solid var(--border);border-radius:14px;padding:18px 20px;box-shadow:var(--shadow-sm);animation:${anim}`}
        >
          <div
            style={s`font-size:11px;letter-spacing:.14em;color:var(--ink-2);text-transform:uppercase;margin-bottom:6px`}
          >
            {goal ? goal.label : "Goal"}
          </div>
          {goal ? (
            <div style={s`display:flex;align-items:baseline;gap:14px`}>
              <span
                className="num"
                style={s`font-size:30px;font-weight:600;letter-spacing:-.02em`}
              >
                {goal.value}
              </span>
              <span style={s`font-size:14px;color:var(--ink-2)`}>
                {goal.target !== null ? (
                  <>
                    target{" "}
                    <span style={s`color:var(--ink);font-weight:600`}>
                      {goal.targetValue ?? goal.target}
                    </span>
                  </>
                ) : (
                  "no target declared"
                )}
              </span>
            </div>
          ) : (
            <div style={s`font-size:14px;color:var(--ink-2)`}>
              No goal is declared for this workflow.
            </div>
          )}

          {goal && (
            <div style={s`margin-top:14px`}>
              <InsightChart
                type={ChartTypes.LINE}
                cadence={cadence}
                anchorTo={win?.totime ?? null}
                windowFrom={win?.fromtime ?? null}
                timeRange={180}
                height="150px"
                metrics={[
                  {
                    metricKey: goal.name,
                    metricLabel: goal.label,
                    ...(goal.unit ? { metricUnit: goal.unit } : {}),
                  },
                ]}
              />
            </div>
          )}

          <div style={s`margin-top:15px`}>
            <SdkGap
              label="static stat, not a series"
              reason="da-insight-sdk's BIGNUMBER requires a timeGrain and resolves its chart config asynchronously, even when data is passed in directly. A guardrail is a point-in-time figure read off the finalized context graph, not a time series, so it has no honest timeGrain to give — and turning a synchronous chip into an async card would add a loading state to a value that is already in hand."
            />
          </div>
          <div style={s`display:flex;gap:8px;flex-wrap:wrap`}>
            {guardrails.map((g) => (
              <div
                key={g.key}
                style={s`display:flex;align-items:center;gap:8px;background:${g.bg};border:1px solid ${g.bd};border-radius:9px;padding:7px 11px`}
              >
                <span
                  style={s`width:8px;height:8px;border-radius:50%;background:${g.dot}`}
                />
                <span
                  style={s`font-size:13px;color:var(--ink-2);font-weight:500`}
                >
                  {g.label}
                </span>
                <span
                  className="num"
                  style={s`font-size:13px;font-weight:600;color:${g.valFg}`}
                >
                  {g.val}
                </span>
              </div>
            ))}
          </div>
        </Block>
    ),
    funnel: (anim) => (
        <Block
          id="act-funnel"
          title="The funnel · by motion"
          style={s`background:var(--sunk);border:1px solid var(--border);border-radius:14px;padding:16px 18px;animation:${anim}`}
        >
          <div
            style={s`font-weight:700;font-size:14px;letter-spacing:-.01em;margin-bottom:13px`}
          >
            The funnel · by motion
          </div>
          <FunnelTracks tracks={funnel} />
        </Block>
    ),
    comparison: (anim) => (
        <Block
          id="act-comparison"
          title="Track health · this week"
          style={s`background:var(--surface);border:1px solid var(--border);border-radius:14px;padding:16px 18px;animation:${anim}`}
        >
          <div
            style={s`font-weight:700;font-size:14px;letter-spacing:-.01em;margin-bottom:13px`}
          >
            Track health
          </div>
          <FunnelTracks tracks={funnel} />
        </Block>
    ),
    stuck: (anim) => (
        <Block
          id="act-stuck"
          title="Stuck accounts"
          style={s`background:var(--surface);border:1px solid var(--border);border-top:2px solid var(--neg-dot);border-radius:14px;overflow:hidden;animation:${anim}`}
        >
          <div
            style={s`padding:15px 17px 12px;border-bottom:1px solid var(--border-2)`}
          >
            <span
              style={s`font-weight:800;font-size:14px;letter-spacing:-.02em`}
            >
              Stuck accounts
            </span>
          </div>
          {worklist.map((w) => (
            <div
              key={w.id}
              style={s`display:flex;align-items:center;justify-content:space-between;gap:10px;padding:13px 16px;border-bottom:1px solid var(--fill)`}
            >
              <div
                style={s`display:flex;align-items:flex-start;gap:10px;min-width:0`}
              >
                <span
                  style={s`width:9px;height:9px;border-radius:50%;background:${w.dot};margin-top:5px;flex-shrink:0`}
                />
                <div style={s`min-width:0`}>
                  <div
                    style={s`font-weight:700;font-size:14px;letter-spacing:-.01em`}
                  >
                    {w.name}
                  </div>
                  <div
                    style={s`font-size:13px;color:var(--ink-2);margin-top:3px`}
                  >
                    {w.why}
                  </div>
                </div>
              </div>
              <button
                style={s`flex-shrink:0;background:var(--ink);color:var(--surface);border:none;border-radius:8px;padding:7px 13px;font-weight:600;font-size:13px;cursor:pointer`}
              >
                {w.verb}
              </button>
            </div>
          ))}
        </Block>
    ),
  };

  return (
    <div style={s`display:flex;flex-direction:column;gap:14px;max-width:920px`}>
      <div style={s`display:flex;align-items:baseline;gap:10px`}>
        <span style={s`font-weight:800;font-size:19px;letter-spacing:-.02em`}>
          Now
        </span>
        <span style={s`font-size:13px;color:var(--ink-2)`}>this week</span>
        <button
          onClick={app.onOpenSurfacePlan}
          style={s`margin-left:auto;font-size:12px;font-weight:600;color:var(--ink-2);background:var(--surface);border:1px solid var(--border);border-radius:8px;padding:5px 10px;cursor:pointer`}
        >
          ⇅ order
        </button>
      </div>

      {surfaceItems.map((item, i) => {
        const slot = build.at(i);
        if (!slot.shown) {
          const shape =
            item.kind === "block" && item.id === "goal"
              ? "metric"
              : item.kind === "block" && item.id === "stuck"
                ? "rows"
                : "funnel";
          return <Skeleton key={item.id} shape={shape} />;
        }
        return (
          <Fragment key={item.id}>
            {item.kind === "block"
              ? BLOCKS[item.id]?.(slot.anim)
              : <SurfaceBeatCard beat={item.beat} anim={slot.anim} />}
          </Fragment>
        );
      })}
    </div>
  );
}
