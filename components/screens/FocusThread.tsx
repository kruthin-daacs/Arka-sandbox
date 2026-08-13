"use client";

import { s } from "@/lib/css";
import { churnAccounts, deriveFocusRows } from "@/lib/derive";
import { useApp } from "@/lib/store";
import { Block } from "@/components/Block";
import { BuildStatus } from "@/components/BuildStatus";
import { Skeleton } from "@/components/Skeleton";
import { Crafted } from "@/components/Crafted";

/** Screen 4 — a slice's share of the whole book, not its own book. */
export function FocusThread() {
  const app = useApp();
  const rows = deriveFocusRows(app.reveal);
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
        <span style={s`font-size:13px;color:var(--ink-2)`}>
          thread · segment = SMB
        </span>
      </div>

      <div
        style={s`display:flex;align-items:baseline;gap:12px;margin-bottom:4px;flex-wrap:wrap`}
      >
        <h2 style={s`font-size:19px;font-weight:800;letter-spacing:-.03em`}>
          Revenue · SMB
        </h2>
        <span style={s`font-size:13px;color:var(--ink-2)`}>SMB · August</span>
      </div>

      <div style={s`margin-top:16px`}>
        <BuildStatus />
      </div>

      <div style={s`display:flex;flex-direction:column;gap:12px`}>
        {rows.map((f) =>
          !f.shown ? (
            <Skeleton key={f.n} shape={f.isFootnote ? "thin" : "row"} />
          ) : (
            <Block
              key={f.n}
              id={`focus-${f.n}`}
              title={f.label}
              style={s`background:${f.bg};border:1px solid var(--border);border-left:${f.leftRule};border-radius:14px;padding:${f.pad};animation:${f.anim}`}
            >
              <div
                style={s`display:flex;align-items:center;gap:11px;flex-wrap:wrap`}
              >
                <span
                  className="num"
                  style={s`width:24px;height:24px;border-radius:7px;background:${f.numBg};color:${f.numFg};display:flex;align-items:center;justify-content:center;font-size:13px;font-weight:600;flex-shrink:0`}
                >
                  {f.n}
                </span>
                <span
                  style={s`font-weight:700;font-size:${f.labelSize};letter-spacing:-.01em;color:${f.labelFg}`}
                >
                  {f.label}
                </span>
                <span
                  style={s`font-size:11px;letter-spacing:.05em;text-transform:uppercase;color:var(--accent);background:var(--accent-bg);border:1px solid var(--accent-bd);border-radius:5px;padding:1px 7px`}
                >
                  SMB
                </span>
                {f.tag && (
                  <span
                    style={s`font-size:11px;letter-spacing:.05em;text-transform:uppercase;color:var(--neg);background:var(--neg-bg);border:1px solid var(--neg-bd);border-radius:5px;padding:1px 7px`}
                  >
                    {f.tag}
                  </span>
                )}
                {f.share && (
                  <span
                    style={s`margin-left:auto;display:flex;align-items:baseline;gap:6px`}
                  >
                    <span
                      className="num"
                      style={s`font-size:19px;font-weight:600;letter-spacing:-.02em;color:${f.shareFg}`}
                    >
                      {f.share}
                    </span>
                    <span style={s`font-size:13px;color:var(--ink-2)`}>
                      of book
                    </span>
                  </span>
                )}
              </div>

              <div style={s`padding-left:35px;margin-top:10px`}>
                {/* 1·3·4·5 share rows */}
                {f.isShare && (
                  <>
                    <div
                      style={s`display:flex;align-items:baseline;gap:12px;margin-bottom:10px;flex-wrap:wrap`}
                    >
                      <span
                        className="num"
                        style={s`font-size:19px;font-weight:600;color:${f.valFg}`}
                      >
                        {f.val}
                      </span>
                      <span
                        className="num"
                        style={s`font-size:13px;color:var(--ink-2)`}
                      >
                        {f.note}
                      </span>
                    </div>
                    <div
                      style={s`height:22px;border-radius:7px;overflow:hidden;display:flex;background:var(--fill);border:1px solid var(--border-2)`}
                    >
                      <div
                        style={s`width:${f.share};background:${f.fill};display:flex;align-items:center;padding-left:9px`}
                      >
                        <span
                          style={s`font-size:13px;color:var(--surface);font-weight:600`}
                        >
                          SMB
                        </span>
                      </div>
                      <div
                        style={s`flex:1;display:flex;align-items:center;justify-content:flex-end;padding-right:9px`}
                      >
                        <span style={s`font-size:13px;color:var(--ink-2)`}>
                          rest of book
                        </span>
                      </div>
                    </div>
                  </>
                )}

                {/* 2 churn share + inherited delta + contributors */}
                {f.isChurn && (
                  <>
                    <Block
                      id="churn"
                      title="Churn · SMB"
                      className="hov-neg"
                      style={s`display:flex;align-items:baseline;gap:12px;flex-wrap:wrap;margin-bottom:10px;border-radius:9px;margin-left:-7px;margin-right:-7px;padding:5px 7px`}
                    >
                      <span
                        className="num"
                        style={s`font-size:19px;font-weight:600;color:var(--neg)`}
                      >
                        $0.17M · 8.5%
                      </span>
                      <span
                        className="num"
                        style={s`font-size:13px;color:var(--ink-2)`}
                      >
                        book 6.2%
                      </span>
                      <span
                        className="num"
                        style={s`font-size:13px;color:var(--neg);font-weight:600`}
                      >
                        ▲ +$45K vs July
                      </span>
                      <span
                        style={s`font-size:11px;letter-spacing:.05em;text-transform:uppercase;color:var(--make);background:var(--make-bg);border:1px solid var(--make-bd);border-radius:6px;padding:2px 7px;align-self:center`}
                      >
                        ask ↗
                      </span>
                    </Block>
                    <div
                      style={s`height:22px;border-radius:7px;overflow:hidden;display:flex;background:var(--fill);border:1px solid var(--border-2);margin-bottom:11px`}
                    >
                      <div
                        style={s`width:55%;background:var(--neg-dot);display:flex;align-items:center;padding-left:9px`}
                      >
                        <span
                          style={s`font-size:13px;color:var(--surface);font-weight:600`}
                        >
                          SMB · 55% of the book&apos;s churn
                        </span>
                      </div>
                      <div style={s`flex:1`} />
                    </div>
                    <div
                      style={s`display:flex;gap:8px;flex-wrap:wrap;margin-bottom:8px`}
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
                    <div style={s`font-size:13px;color:var(--ink-2)`}>
                      = the whole SMB increase — inherited from the review,
                      evidence not a worklist.
                    </div>
                  </>
                )}

                {/* 6 kept gauges vs the book.
                    No verdict chip here. Each gauge is red and carries the
                    book's figure in brackets, so "below the book" is already
                    said twice; beat 7 then says it in prose, with the reason.
                    A chip would be the third telling of one fact. Contrast the
                    Review's "≈ held flat", which is kept: that one adds a
                    judgment the numbers can't make on their own. */}
                {f.isKept && (
                  <div
                    style={s`display:flex;align-items:center;gap:24px;flex-wrap:wrap`}
                  >
                    <div style={s`display:flex;align-items:baseline;gap:8px`}>
                      <span
                        className="num"
                        style={s`font-size:19px;font-weight:600;color:var(--neg)`}
                      >
                        93.9%
                      </span>
                      <span style={s`font-size:13px;color:var(--ink-2)`}>
                        NRR (book 98.3%)
                      </span>
                    </div>
                    <div style={s`display:flex;align-items:baseline;gap:8px`}>
                      <span
                        className="num"
                        style={s`font-size:19px;font-weight:600;color:var(--neg)`}
                      >
                        83.4%
                      </span>
                      <span style={s`font-size:13px;color:var(--ink-2)`}>
                        GRR (book 88.3%)
                      </span>
                    </div>
                  </div>
                )}

                {/* 7 what's different about SMB */}
                {f.isRead && (
                  <p
                    style={s`font-size:14px;color:var(--ink);line-height:1.5;max-width:none`}
                  >
                    <Crafted>
                      SMB is your <b>engine</b> and your <b>leak</b> at once —
                      40% of the book, but 55% of new business and 55% of churn.
                      Growing faster (22.7% vs 18.6%) and leaking faster (8.5%
                      vs 6.2%). The blended numbers can&apos;t show you this.
                    </Crafted>
                  </p>
                )}

                {/* 8 SMB backlog footnote */}
                {f.isFootnote && (
                  <div
                    className="num"
                    style={s`font-size:13px;color:var(--ink-2)`}
                  >
                    $0.09M
                  </div>
                )}
              </div>
            </Block>
          ),
        )}
      </div>
    </div>
  );
}
