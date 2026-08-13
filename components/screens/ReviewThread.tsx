"use client";

import { s } from "@/lib/css";
import {
  IS_COPILOT,
  churnAccounts,
  deriveActReviewFunnel,
  deriveActReviewReveal,
  deriveReviewBridge,
  deriveReviewRows,
  deriveWorkflowChrome,
} from "@/lib/derive";
import { useApp } from "@/lib/store";
import { Block } from "@/components/Block";
import { BuildStatus } from "@/components/BuildStatus";
import { Skeleton } from "@/components/Skeleton";
import { Crafted } from "@/components/Crafted";
import { FunnelTracks } from "@/components/FunnelTracks";
import { MovementBridge } from "@/components/MovementBridge";

/**
 * Screen 3 — a closed reading of what changed, read outside-in. The analyst
 * voice: every number is a delta against the prior period, where the live
 * surface stated levels.
 */
export function ReviewThread() {
  const app = useApp();
  const wf = deriveWorkflowChrome(app.workflow);

  return (
    <div
      style={s`max-width:940px;margin:0 auto;padding:20px 26px 90px;animation:vFade .4s ease both`}
    >
      {/* way-back + breadcrumb (surface is the container behind) */}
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

      {/* the thread narrates its own assembly, beat by beat */}
      <div style={s`margin-top:16px`}>
        <BuildStatus />
      </div>

      {wf.isActivation ? <ActivationReview /> : <RevenueReview />}
    </div>
  );
}

/* ------------------------------------------------------------------ *
 * Revenue — five beats: landed, moved, kept, what's different, footnote
 * ------------------------------------------------------------------ */

function RevenueReview() {
  const app = useApp();
  const rows = deriveReviewRows(app.reveal);
  const bridge = deriveReviewBridge();

  return (
    <div style={s`display:flex;flex-direction:column;gap:12px`}>
      {rows.map((r) =>
        !r.shown ? (
          /* the beat, in the shape it will take */
          <Skeleton
            key={r.n}
            shape={r.isChurn ? "chart" : r.isFootnote ? "thin" : "row"}
          />
        ) : (
          /* Each beat of the read is its own block — the thing it states is the
           thing you can ask about. */
          <Block
            key={r.n}
            id={`review-${r.n}`}
            title={r.label}
            style={s`background:${r.bg};border:1px solid ${r.bd};border-left:${r.leftRule};border-radius:14px;padding:${r.pad};animation:${r.anim}`}
          >
            <div
              style={s`display:flex;align-items:center;gap:11px;flex-wrap:wrap`}
            >
              <span
                className="num"
                style={s`width:24px;height:24px;border-radius:7px;background:${r.numBg};color:${r.numFg};display:flex;align-items:center;justify-content:center;font-size:13px;font-weight:600;flex-shrink:0`}
              >
                {r.n}
              </span>
              <span
                style={s`font-weight:700;font-size:${r.labelSize};letter-spacing:-.01em;color:${r.labelFg}`}
              >
                {r.label}
              </span>
              {r.tag && (
                <span
                  style={s`font-size:11px;letter-spacing:.05em;text-transform:uppercase;color:var(--neg);background:var(--neg-bg);border:1px solid var(--neg-bd);border-radius:5px;padding:1px 7px`}
                >
                  {r.tag}
                </span>
              )}
            </div>

            <div style={s`padding-left:35px;margin-top:10px`}>
              {/* 1 landed */}
              {r.isLanded && (
                <>
                  <div
                    style={s`display:flex;align-items:baseline;gap:16px;flex-wrap:wrap`}
                  >
                    <span
                      className="num"
                      style={s`font-size:30px;font-weight:600;letter-spacing:-.02em`}
                    >
                      $4.98M
                    </span>
                    <span
                      className="num"
                      style={s`font-size:14px;font-weight:600;color:var(--pos)`}
                    >
                      +$0.78M net new{" "}
                      <span style={s`color:var(--pos-dot)`}>+18.6%</span>
                    </span>
                  </div>
                  <div
                    className="num"
                    style={s`font-size:13px;color:var(--ink-2);margin-top:7px`}
                  >
                    vs July +$0.65M · +18.3% — steady +0.3pp
                  </div>
                </>
              )}

              {/* 2 moved: the net-new bridge, then the worst mover hoisted with
                its contributors — "and where" is the segment answer */}
              {r.isChurn && (
                <>
                  <div style={s`margin-bottom:14px`}>
                    <MovementBridge bridge={bridge} />
                    <div
                      style={s`font-size:13px;color:var(--ink-2);margin-top:6px`}
                    >
                      <Crafted>
                        How net-new changed vs July:{" "}
                        <span
                          className="num"
                          style={s`color:var(--ink);font-weight:600`}
                        >
                          +$0.13M
                        </span>{" "}
                        more — more new and expansion, partly given back by
                        worse churn.
                      </Crafted>
                    </div>
                  </div>

                  <Block
                    id="churn"
                    title="Churn · this month"
                    className="hov-neg"
                    style={s`display:flex;align-items:baseline;gap:12px;flex-wrap:wrap;border-radius:9px;margin:-4px -7px 0;padding:5px 7px`}
                  >
                    <span
                      className="num"
                      style={s`font-size:19px;font-weight:600;color:var(--neg)`}
                    >
                      $0.31M · 6.2%
                    </span>
                    <span
                      className="num"
                      style={s`font-size:13px;color:var(--ink-2)`}
                    >
                      was $0.24M · 4.8%
                    </span>
                    <span
                      className="num"
                      style={s`font-size:13px;color:var(--neg);font-weight:600`}
                    >
                      ▲ +$0.07M · rate +1.4pp
                    </span>
                    <span
                      style={s`font-size:11px;letter-spacing:.05em;text-transform:uppercase;color:var(--make);background:var(--make-bg);border:1px solid var(--make-bd);border-radius:6px;padding:2px 7px;align-self:center`}
                    >
                      ask ↗
                    </span>
                  </Block>
                  <div
                    style={s`margin-top:12px;background:var(--surface);border:1px solid var(--border-2);border-radius:10px;padding:12px 14px`}
                  >
                    <div
                      style={s`font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:var(--ink-2);margin-bottom:9px`}
                    >
                      Behind the +$0.07M increase
                    </div>
                    <div
                      style={s`display:flex;gap:18px;flex-wrap:wrap;margin-bottom:10px`}
                    >
                      <span
                        className="num"
                        style={s`font-size:13px;color:var(--ink-2)`}
                      >
                        SMB{" "}
                        <span style={s`color:var(--neg);font-weight:600`}>
                          +$45K
                        </span>{" "}
                        (64%)
                      </span>
                      <span
                        className="num"
                        style={s`font-size:13px;color:var(--ink-2)`}
                      >
                        Mid +$16K
                      </span>
                      <span
                        className="num"
                        style={s`font-size:13px;color:var(--ink-2)`}
                      >
                        Ent +$9K
                      </span>
                    </div>
                    <div
                      style={s`display:flex;gap:8px;flex-wrap:wrap;margin-bottom:11px`}
                    >
                      {churnAccounts.map((a) => (
                        <span
                          key={a}
                          className="num"
                          style={s`font-size:13px;color:var(--neg);background:var(--neg-bg);border:1px solid var(--neg-bd);border-radius:7px;padding:3px 9px`}
                        >
                          {a}
                        </span>
                      ))}
                    </div>
                    <div
                      style={s`font-size:13px;color:var(--ink-2);margin-bottom:11px`}
                    >
                      <span
                        className="num"
                        style={s`color:var(--ink);font-weight:600`}
                      >
                        Three accounts · 64% of the increase
                      </span>
                    </div>
                    <button
                      onClick={app.onOpenFocus}
                      style={s`display:flex;align-items:center;gap:8px;background:var(--surface);border:1px solid var(--accent-bd);border-radius:8px;padding:7px 12px;color:var(--accent);font-weight:600;font-size:13px;cursor:pointer`}
                    >
                      Focus on SMB <span style={s`font-size:13px`}>→</span>
                    </button>
                  </div>
                </>
              )}

              {/* a mover stated as its own line — kept for recipes that hoist one */}
              {r.isMove && (
                <div
                  style={s`display:flex;align-items:baseline;gap:14px;flex-wrap:wrap`}
                >
                  <span
                    className="num"
                    style={s`font-size:19px;font-weight:600;color:${r.valFg}`}
                  >
                    {r.val}
                  </span>
                  <span
                    className="num"
                    style={s`font-size:13px;color:var(--ink-2)`}
                  >
                    {r.prev}
                  </span>
                  <span
                    className="num"
                    style={s`font-size:13px;font-weight:600;color:${r.deltaFg}`}
                  >
                    {r.delta}
                  </span>
                </div>
              )}

              {/* 3 kept */}
              {r.isKept && (
                <div
                  style={s`display:flex;align-items:center;gap:24px;flex-wrap:wrap`}
                >
                  <div style={s`display:flex;align-items:baseline;gap:8px`}>
                    <span
                      className="num"
                      style={s`font-size:19px;font-weight:600`}
                    >
                      98.3%
                    </span>
                    <span style={s`font-size:13px;color:var(--ink-2)`}>
                      NRR (was 98.0%)
                    </span>
                  </div>
                  <div style={s`display:flex;align-items:baseline;gap:8px`}>
                    <span
                      className="num"
                      style={s`font-size:19px;font-weight:600`}
                    >
                      88.3%
                    </span>
                    <span style={s`font-size:13px;color:var(--ink-2)`}>
                      GRR (was 88.2%)
                    </span>
                  </div>
                  <span
                    style={s`font-size:13px;color:var(--ink-2);background:var(--fill);border-radius:7px;padding:4px 10px`}
                  >
                    ≈ held flat
                  </span>
                </div>
              )}

              {/* 4 what's different — stance seam */}
              {r.isRead && (
                <>
                  {IS_COPILOT ? (
                    <p
                      style={s`font-size:14px;color:var(--ink);line-height:1.5;margin-bottom:12px;max-width:none`}
                    >
                      <Crafted>
                        Growth leaned on new (
                        <span className="num" style={s`color:var(--pos)`}>
                          +$0.13M
                        </span>
                        ) &amp; expansion (
                        <span className="num" style={s`color:var(--pos)`}>
                          +$0.07M
                        </span>
                        ); churn worsened{" "}
                        <span className="num" style={s`color:var(--neg)`}>
                          +$0.07M
                        </span>
                        , concentrated in SMB; retention read flat because
                        expansion exactly offset the churn rise.
                      </Crafted>
                    </p>
                  ) : (
                    <p
                      style={s`font-size:13px;color:var(--ink-2);margin-bottom:12px;max-width:none`}
                    >
                      Drivers weighted evenly — this voice reports the
                      reconciliation without a synthesized read.
                    </p>
                  )}
                  <div
                    style={s`display:flex;align-items:center;gap:10px;flex-wrap:wrap;background:var(--surface-2);border:1px solid var(--border-2);border-radius:10px;padding:11px 14px`}
                  >
                    <span
                      className="num"
                      style={s`font-size:13px;color:var(--pos);font-weight:600`}
                    >
                      New +0.13
                    </span>
                    <span style={s`color:var(--border)`}>·</span>
                    <span
                      className="num"
                      style={s`font-size:13px;color:var(--pos);font-weight:600`}
                    >
                      Exp +0.07
                    </span>
                    <span style={s`color:var(--border)`}>·</span>
                    <span style={s`font-size:13px;color:var(--ink-2)`}>
                      Contraction flat
                    </span>
                    <span style={s`color:var(--border)`}>·</span>
                    <span
                      style={s`font-size:13px;color:var(--neg);font-weight:600`}
                    >
                      Churn −0.07
                    </span>
                    <span
                      style={s`font-size:13px;color:var(--ink);font-weight:700;margin-left:auto`}
                    >
                      = +$0.13M more net new than July
                    </span>
                  </div>
                </>
              )}

              {/* 5 backlog footnote */}
              {r.isFootnote && (
                <div
                  className="num"
                  style={s`font-size:13px;color:var(--ink-2)`}
                >
                  $0.21M <span style={s`color:var(--ink-2)`}>(was $0.18M)</span>
                </div>
              )}
            </div>
          </Block>
        ),
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ *
 * Activation — the same four beats, but the funnel re-lensed to deltas
 * ------------------------------------------------------------------ */

function ActivationReview() {
  const app = useApp();
  const funnel = deriveActReviewFunnel();
  const reveal = deriveActReviewReveal(app.reveal);
  const card = (i: number) =>
    s`background:var(--surface);border:1px solid var(--border);border-radius:14px;padding:16px 18px;animation:${reveal[i].anim}`;
  const beat = s`font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:var(--ink-2);margin-bottom:10px`;

  return (
    <div style={s`display:flex;flex-direction:column;gap:12px`}>
      {/* 1 landed */}
      {!reveal[0].shown && <Skeleton shape="row" />}
      {reveal[0].shown && (
        <Block id="act-landed" title="Where activation landed" style={card(0)}>
          <div style={beat}>Where did activation land this week?</div>
          <div
            style={s`display:flex;align-items:baseline;gap:16px;flex-wrap:wrap`}
          >
            <span
              className="num"
              style={s`font-size:30px;font-weight:600;letter-spacing:-.02em`}
            >
              23.8%
            </span>
            <span
              className="num"
              style={s`font-size:14px;font-weight:600;color:var(--neg)`}
            >
              ▼ 2.6pp
            </span>
          </div>
          <div
            className="num"
            style={s`font-size:13px;color:var(--ink-2);margin-top:7px`}
          >
            was 26.4% last week
          </div>
        </Block>
      )}

      {/* 2 moved — which step, on which track */}
      {!reveal[1].shown && <Skeleton shape="row" />}
      {reveal[1].shown && (
        <Block id="act-moved" title="Which step moved" style={card(1)}>
          <div style={beat}>Which step moved — on which track?</div>
          <FunnelTracks tracks={funnel} deltas />
          <div
            style={s`margin-top:12px;background:var(--surface);border:1px solid var(--border-2);border-radius:10px;padding:12px 14px`}
          >
            <div
              style={s`display:flex;align-items:center;flex-wrap:wrap;gap:6px;font-size:13px;color:var(--neg);font-weight:600;margin-bottom:9px`}
            >
              The entire drop is one step on one track — self-serve Connect Data
              <span
                style={s`font-size:11px;letter-spacing:.05em;text-transform:uppercase;color:var(--caution);background:var(--caution-bg);border:1px solid var(--caution-bd);border-radius:6px;padding:1px 7px`}
              >
                the change is 100% self-serve
              </span>
            </div>
            <div
              className="num"
              style={s`font-size:13px;color:var(--ink-2);line-height:1.5`}
            >
              Sales-led clears the same stage at a 92% rate (8% leak) —{" "}
              <span style={s`color:var(--pos);font-weight:600`}>held</span>.
              ≈136 fewer accounts connected their data than last week&apos;s
              rate. The product isn&apos;t the problem; the self-serve path is.
            </div>
          </div>
        </Block>
      )}

      {/* 3 kept — did onboarding quality hold */}
      {!reveal[2].shown && <Skeleton shape="row" />}
      {reveal[2].shown && (
        <Block
          id="act-kept"
          title="Did onboarding quality hold"
          style={card(2)}
        >
          <div style={beat}>Did onboarding quality hold?</div>
          <div style={s`display:flex;gap:26px;flex-wrap:wrap`}>
            <div style={s`display:flex;align-items:baseline;gap:8px`}>
              <span className="num" style={s`font-size:19px;font-weight:600`}>
                2.1 days
              </span>
              <span style={s`font-size:13px;color:var(--ink-2)`}>
                Time-to-Value · was 2.0 · +0.1d
              </span>
            </div>
            <div style={s`display:flex;align-items:baseline;gap:8px`}>
              <span className="num" style={s`font-size:19px;font-weight:600`}>
                ±3.4pp
              </span>
              <span style={s`font-size:13px;color:var(--ink-2)`}>
                Cohort variance · was ±3.2pp
              </span>
            </div>
          </div>
          <div
            className="num"
            style={s`font-size:13px;color:var(--ink-2);margin-top:9px;line-height:1.5`}
          >
            Both within band — those who activate still reach value as fast; the
            leak is upstream, at Connect Data.
          </div>
        </Block>
      )}

      {/* 4 what's different */}
      {!reveal[3].shown && <Skeleton shape="row" />}
      {reveal[3].shown && (
        <Block
          id="act-read"
          title="What's different from last week"
          style={card(3)}
        >
          <div style={beat}>What&apos;s different from last week?</div>
          <p style={s`font-size:14px;color:var(--ink);line-height:1.5`}>
            <Crafted>
              Not a broad decline —{" "}
              <span style={s`color:var(--neg)`}>one step, one track</span>. Fix
              the self-serve Connect Data path; the product isn&apos;t the
              problem.
            </Crafted>
          </p>
        </Block>
      )}
    </div>
  );
}
