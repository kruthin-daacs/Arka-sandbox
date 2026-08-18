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
  deriveSurfaceBridge,
  deriveSurfaceOrder,
  deriveWorkflowChrome,
  deriveWorklist,
} from "@/lib/derive";
import { DEFER, cadenceFor, goalFor, windowFor } from "@/lib/data";
import { useApp } from "@/lib/store";
import { Block } from "@/components/Block";
import { BuildStatus } from "@/components/BuildStatus";
import { Skeleton } from "@/components/Skeleton";
import { Crafted } from "@/components/Crafted";
import { FunnelTracks } from "@/components/FunnelTracks";
import { ChartTypes, InsightChart } from "@/components/InsightChart";
import { MovementBridge } from "@/components/MovementBridge";
import { MoverComposition } from "@/components/MoverComposition";
import { SdkGap } from "@/components/SdkGap";

/**
 * Screen 2 — the live operating surface for one workflow. Two are written up:
 * Revenue engine (Company altitude, monthly) and Activation (Functional,
 * weekly). Both speak in the mirror voice: what the levels are right now.
 * Change belongs to a Review thread.
 */
export function Surface() {
  const app = useApp();
  const wf = deriveWorkflowChrome(app.workflow);
  const modelCells = deriveModelCells();

  const modelBtnBg = app.modelView ? "var(--ink)" : "var(--surface)";
  const modelBtnFg = app.modelView ? "var(--surface)" : "var(--ink)";
  const modelBtnBd = app.modelView ? "var(--ink)" : "var(--border)";

  /* Model view is only written up for Revenue, so leaving Activation can't
     strand you in an empty one. */
  const modelOpen = app.modelView && wf.showModelBtn;

  return (
    <div
      style={s`max-width:1160px;margin:0 auto;padding:20px 26px 90px;animation:vFade .4s ease both`}
    >
      {/* surface header: breadcrumb · Atlas · Model view */}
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
        {wf.showModelBtn && (
          <button
            onClick={app.toggleModel}
            style={s`margin-left:auto;display:flex;align-items:center;gap:7px;background:${modelBtnBg};border:1px solid ${modelBtnBd};border-radius:8px;padding:7px 12px;color:${modelBtnFg};font-weight:600;font-size:13px;cursor:pointer`}
          >
            ⊞ Model view
          </button>
        )}
      </div>

      {/* first-thread guide (one-time; walked-to-once, not permanent furniture) */}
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

      {/* MODEL VIEW (alternate full-screen state) */}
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

      {/* the screen says what it is doing while it does it */}
      {!modelOpen && <BuildStatus />}

      {!modelOpen &&
        (wf.isActivation ? <ActivationSurface /> : <RevenueSurface />)}
    </div>
  );
}

/* ------------------------------------------------------------------ *
 * Revenue engine — a goal, the movers behind it, and today's worklist
 * ------------------------------------------------------------------ */

function RevenueSurface() {
  const app = useApp();
  const guardrails = deriveGuardrails();
  const bridge = deriveSurfaceBridge();
  const goal = goalFor("revenue");
  const cadence = cadenceFor("revenue");
  const win = windowFor("revenue");
  const { worklist, openCount, hasWork, worklistEmpty, worklistUnassessed } = deriveWorklist(
    app.rows,
    app.menuFor,
    app.demoSteady,
  );
  const steady = app.demoSteady;

  /* The four blocks of this surface, in the order they are built: the read, the
     level, the movements, the worklist. */
  const build = deriveBuild("surface", "revenue", app.reveal);

  /* Block order is the skill's step order — operate-revenue.yaml — or the order
     a surface plan was last confirmed in. Slot 0 is the composed read (lead /
     steady), which no step names and which stays at the top. */
  const surfaceOrder = deriveSurfaceOrder("revenue", app.beatOrder["surface:revenue"]);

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
                {/* The prototype printed $4.98M, "→ ARR $59.8M" and
                    "≈ 121K active paid seats × $41 ARPU" as literals. The goal
                    is the model's to state; ARR and the seats × ARPU identity
                    were derived figures no source here computes, so they are
                    not restated as if they were. */}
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
                            {goal.target}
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

            {/* A real trend for the goal, from the SDK. Nothing in the
                prototype showed movement over time — this is the first thing on
                the surface that does, and it needs the warehouse rather than the
                graph's single stored figure. */}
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
                  key={g.id}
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

            {/* promoted attachment (your-view only) */}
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
                <MovementBridge bridge={bridge} />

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
                  {/* "· share of book: SMB 40%" was a literal. The legend
                      itself is real — those are the primary slice's members as
                      finalize persisted them — but each member's share of the
                      book is a contributor read the graph does not store. */}
                </div>

                {/* who moved it — each mover's split across the primary
                    dimension, so an over-indexed member is visible without
                    opening a Focus. Was an empty grid: see MoverComposition. */}
                <MoverComposition wf="revenue" />
              </>
            )}
          </Block>
    ),
  };

  return (
    <div
      style={s`display:grid;grid-template-columns:1fr 340px;gap:22px;align-items:start`}
    >
      {/* MONITOR REGISTER column */}
      <div style={s`display:flex;flex-direction:column;gap:14px;min-width:0`}>
        <div style={s`display:flex;align-items:baseline;gap:10px`}>
          <span style={s`font-weight:800;font-size:19px;letter-spacing:-.02em`}>
            Now
          </span>
          <span style={s`font-size:13px;color:var(--ink-2)`}>this month</span>
          {/* The surface has a recipe like a thread does, so it can be reordered
              like one. Pushed to the right and quiet: the order is a setting, not
              the screen's subject. */}
          <button
            onClick={app.onOpenSurfacePlan}
            style={s`margin-left:auto;font-size:12px;font-weight:600;color:var(--ink-2);background:var(--surface);border:1px solid var(--border);border-radius:8px;padding:5px 10px;cursor:pointer`}
          >
            ⇅ order
          </button>
        </div>

        {/* resting state: nothing needs attention */}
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
              {/* The clause "— every driver is within its normal range" was
                  dropped: whether a driver is in band is a judgement against a
                  declared threshold, and this screen has not made it. That
                  nothing is on the worklist is something it does know. */}
              <Crafted>Nothing is on the worklist for this period.</Crafted>
            </div>
            {/* The second line here named specific business facts ("Recurring
                revenue is holding and retention is on its floor") that nothing
                computed. The line above it is a statement about the worklist
                being empty, which this screen does know, so it stays. */}
          </Block>
        )}

        {/* lead insight (loudness/ordering only — existing signals surfaced) */}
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
            {/*
              This block used to assert "Retention is dragging the month — NRR
              98.3%, below the 100% floor" and "Churn ran +$0.07M vs last month,
              concentrated in a few SMB accounts", with a caution dot to match.
              Every part of that was written here rather than computed: the
              figures, the attribution to SMB, and the judgement that retention
              needs a look at all.

              A read like it is what a skill run composes from its surface steps
              — `runSkill` in lib/context/client.ts — which nothing calls yet. So
              this says the read is missing instead of printing one, and the dot
              is neutral because no source has judged this workflow.
            */}
            <div
              style={s`font-size:14px;color:var(--ink-2);line-height:1.5;margin-bottom:13px`}
            >
              No composed read for this period yet. The reading comes from
              running this workflow&apos;s skill over its window; the figures
              below are the model&apos;s stored values, unread.
            </div>
            <button
              onClick={app.onOpenReview}
              style={s`display:flex;align-items:center;gap:8px;background:var(--surface);border:1px solid var(--accent-bd);border-radius:8px;padding:8px 14px;color:var(--accent);font-weight:600;font-size:13px;cursor:pointer`}
            >
              Review the month <span style={s`font-size:13px`}>→</span>
            </button>
          </Block>
        )}

        {/* The two orderable blocks, rendered in the order the skill declares.
            Each takes the animation of the SLOT it lands in rather than a fixed
            index, or a reordered surface would reveal its blocks out of order. */}
        {surfaceOrder.map((id, i) => {
          const slot = build.at(i + 1);
          if (!slot.shown) {
            return <Skeleton key={id} shape={id === "goal" ? "metric" : "chart"} />;
          }
          return <Fragment key={id}>{BLOCKS[id]?.(slot.anim)}</Fragment>;
        })}
      </div>

      {/* ACT REGISTER column (worklist) */}
      {!build.at(3).shown && <Skeleton shape="rows" />}
      {build.at(3).shown && (
        <Block
          id="worklist"
          title="Needs you today"
          style={s`display:flex;flex-direction:column;gap:0;background:var(--surface);border:1px solid var(--border);border-top:2px solid var(--neg-dot);border-radius:14px;overflow:visible;align-self:start;animation:${build.at(3).anim}`}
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

          {/* An ASSESSED calm — the demo's resting state, and what the real one
              will look like once risk signals exist. The tick is earned here. */}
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

          {/* NOT assessed. No tick, no green, no reassurance — this is a gap in
              the model, and it reads as one. */}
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
                Nothing to work from yet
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
                      {/* one primary verb */}
                      <button
                        onClick={() => app.onRowAct(w.id)}
                        style={s`background:var(--ink);color:var(--surface);border:none;border-radius:8px;padding:7px 13px;font-weight:600;font-size:13px;cursor:pointer`}
                      >
                        {w.verb}
                      </button>
                      <div style={s`position:relative`}>
                        {/* defer/dismiss overflow */}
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
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ *
 * Activation — a rate against target, the funnel by motion, who is stuck
 * ------------------------------------------------------------------ */

function ActivationSurface() {
  const app = useApp();
  const guardrails = deriveActGuardrails();
  const funnel = deriveActFunnel();
  const worklist = deriveActWorklist();
  const build = deriveBuild("surface", "activation", app.reveal);
  const goal = goalFor("activation");
  const cadence = cadenceFor("activation");
  const win = windowFor("activation");

  return (
    <div style={s`display:flex;flex-direction:column;gap:14px;max-width:920px`}>
      <div style={s`display:flex;align-items:baseline;gap:10px`}>
        <span style={s`font-weight:800;font-size:19px;letter-spacing:-.02em`}>
          Now
        </span>
        <span style={s`font-size:13px;color:var(--ink-2)`}>this week</span>
      </div>

      {/* where it stands: the rate against its target */}
      {!build.at(0).shown && <Skeleton shape="metric" />}
      {build.at(0).shown && (
        <Block
          id="act-rate"
          title="Activation rate · this week"
          style={s`background:var(--surface);border:1px solid var(--border);border-radius:14px;padding:18px 20px;box-shadow:var(--shadow-sm);animation:${build.at(0).anim}`}
        >
          <div
            style={s`font-size:11px;letter-spacing:.14em;color:var(--ink-2);text-transform:uppercase;margin-bottom:6px`}
          >
            {goal ? goal.label : "Goal"}
          </div>
          {/* Was a literal 23.8% against a literal 26% target. The graph states
              this rate, and states that no target is declared for it — so the
              screen can no longer show it missing its target, because the model
              never said there was one. */}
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
                      {goal.target}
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
                key={g.label}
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

          {/* A "watch" note claimed "The Connect Data leak is self-serve, not
              product-wide — sales-led clears the same stage." It named a stage
              this graph does not have (its self-serve stages are Dashboard
              viewed → Integration connected → Workflow created → Team member
              invited) and compared two tracks nothing had compared. Removed
              rather than reworded: which step leaks worst, and whether it leaks
              on one track or both, is a comparison the model has to make. */}
        </Block>
      )}

      {/* what moved: the funnel, by motion */}
      {!build.at(1).shown && <Skeleton shape="funnel" />}
      {build.at(1).shown && (
        <Block
          id="act-funnel"
          title="The funnel · by motion"
          style={s`background:var(--sunk);border:1px solid var(--border);border-radius:14px;padding:16px 18px;animation:${build.at(1).anim}`}
        >
          <div
            style={s`font-weight:700;font-size:14px;letter-spacing:-.01em;margin-bottom:13px`}
          >
            The funnel · by motion
          </div>
          <FunnelTracks tracks={funnel} />
        </Block>
      )}

      {/* act: who is stuck, and where */}
      {!build.at(2).shown && <Skeleton shape="rows" />}
      {build.at(2).shown && (
        <Block
          id="act-stuck"
          title="Stuck accounts"
          style={s`background:var(--surface);border:1px solid var(--border);border-top:2px solid var(--neg-dot);border-radius:14px;overflow:hidden;animation:${build.at(2).anim}`}
        >
          <div
            style={s`padding:15px 17px 12px;border-bottom:1px solid var(--border-2)`}
          >
            <span
              style={s`font-weight:800;font-size:14px;letter-spacing:-.02em`}
            >
              Stuck accounts
            </span>
            {/* Was "· self-serve, Connect Data" — a track and a stage name
                written in. Which accounts are stuck, on which step, is the
                stalled-census atom's answer, and `deriveActWorklist` is empty
                until it runs. */}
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
      )}
    </div>
  );
}
