"use client";

import { s } from "@/lib/css";
import { derivePlan } from "@/lib/derive";
import { useApp } from "@/lib/store";

export function PlanOverlay() {
  const app = useApp();
  const plan = derivePlan(app);

  return (
    <div
      onClick={app.onCancelPlan}
      style={s`position:fixed;inset:0;z-index:45;display:flex;align-items:flex-start;justify-content:center;background:rgba(15,20,26,.30);padding:40px 24px;overflow:auto;animation:ovIn .2s ease both`}
    >
      <div
        onClick={app.stop}
        style={s`width:700px;max-width:100%;background:var(--surface);border-radius:16px;box-shadow:var(--shadow-panel);overflow:hidden;animation:sheetUp .28s cubic-bezier(.2,.8,.2,1) both`}
      >
        {/* header: type · lead · generated title (✎ renames, doesn't author) */}
        <div style={s`padding:16px 20px 14px;border-bottom:1px solid var(--border-2);background:var(--sunk)`}>
          <div style={s`display:flex;align-items:center;gap:9px;margin-bottom:9px`}>
            <span style={s`font-size:13px;font-weight:700;color:var(--accent);background:var(--accent-bg);border:1px solid var(--accent-bd);border-radius:8px;padding:3px 11px`}>
              {plan.typePill}
            </span>
            <span style={s`font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:var(--ink-2)`}>thread type</span>
            <button
              onClick={app.onCancelPlan}
              style={s`margin-left:auto;background:var(--fill);border:none;border-radius:8px;width:30px;height:30px;color:var(--ink-2);font-size:14px;cursor:pointer`}
            >
              ×
            </button>
          </div>
          <div style={s`font-size:19px;font-weight:700;letter-spacing:-.01em;color:var(--ink)`}>{plan.headline}</div>
          <div style={s`display:flex;align-items:flex-start;gap:9px;margin-top:8px`}>
            <div style={s`flex:1;font-size:13px;color:var(--ink-2);line-height:1.4`}>{plan.title}</div>
            <span
              title="rename"
              style={s`width:26px;height:26px;border-radius:7px;border:1px solid var(--border);background:var(--surface);display:flex;align-items:center;justify-content:center;font-size:13px;color:var(--ink-2);flex-shrink:0;cursor:pointer`}
            >
              ✎
            </span>
          </div>
        </div>

        {/* RESOLVING — beats land one by one, then the plan settles */}
        {plan.resolving && (
          <div style={s`padding:20px 22px 24px`}>
            <div style={s`display:flex;align-items:center;gap:9px;margin-bottom:16px`}>
              <span style={s`width:15px;height:15px;border:2px solid var(--accent-bd);border-top-color:var(--accent);border-radius:50%;display:inline-block;animation:vSpin .7s linear infinite`} />
              <span style={s`font-size:11px;letter-spacing:.07em;text-transform:uppercase;color:var(--accent)`}>working</span>
            </div>
            <div style={s`display:flex;flex-direction:column;gap:14px`}>
              {plan.resolveBeats.map((b) => (
                <div key={b.t} style={s`display:flex;gap:12px;opacity:${b.rowOp};transition:opacity .3s ease`}>
                  <span
                    className="num"
                    style={s`flex-shrink:0;width:20px;height:20px;border-radius:50%;background:${b.dotBg};border:1.5px solid ${b.dotBd};color:var(--surface);font-size:13px;font-weight:700;display:flex;align-items:center;justify-content:center;margin-top:1px;animation:${b.dotPulse}`}
                  >
                    {b.dotMark}
                  </span>
                  <div style={s`flex:1;min-width:0`}>
                    <div style={s`font-size:14px;font-weight:${b.titleWt};color:${b.titleFg};letter-spacing:-.01em`}>{b.t}</div>
                    {b.showRecipe && (
                      <div style={s`font-size:13px;color:${b.recipeFg};margin-top:4px;animation:beatIn .3s ease both`}>{b.r}</div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {plan.settled && (
          <>
            <div style={s`padding:16px 20px 18px;max-height:64vh;overflow:auto`}>
              <div style={s`display:flex;align-items:center;gap:9px;flex-wrap:wrap`}>
                {plan.scopeChips.map((c) => (
                  <div key={c.k} style={s`position:relative`}>
                    <button
                      onClick={c.menu ? () => app.onToggleScopeMenu(c.k) : undefined}
                      style={s`display:flex;align-items:center;gap:7px;background:var(--surface);border:1px solid var(--border);border-radius:9px;padding:7px 11px;cursor:${c.cursor}`}
                    >
                      <span style={s`font-size:11px;letter-spacing:.05em;text-transform:uppercase;color:var(--ink-2)`}>{c.label}</span>
                      <span style={s`font-size:13px;font-weight:600;color:var(--ink)`}>{c.v}</span>
                      {c.menu && <span style={s`color:var(--ink-2);font-size:13px`}>▾</span>}
                    </button>
                    {c.open && (
                      <div style={s`position:absolute;top:38px;left:0;z-index:6;background:var(--surface);border:1px solid var(--border);border-radius:9px;box-shadow:var(--shadow-lg);padding:5px;min-width:200px;animation:panelIn .16s ease both`}>
                        {c.opts.map((o) => (
                          <button
                            key={o}
                            className="hov-row"
                            onClick={() => app.onSetScope(c.k, o)}
                            style={s`display:block;width:100%;text-align:left;background:none;border:none;border-radius:6px;padding:7px 9px;font-size:13px;color:var(--ink);cursor:pointer`}
                          >
                            {o}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
                <span style={s`font-size:13px;color:var(--accent);background:var(--accent-bg);border:1px solid var(--accent-bd);border-radius:10px;padding:3px 9px`}>
                  ← edit these = re-plan
                </span>
              </div>

              {/* dedup banner · only when a match already exists */}
              {plan.dedupShow && (
                <div style={s`display:flex;align-items:center;justify-content:space-between;gap:12px;margin-top:12px;padding:10px 13px;border:1.5px dashed var(--caution-dot);background:var(--caution-bg);border-radius:11px`}>
                  <div style={s`font-size:13px;color:var(--ink);line-height:1.35`}>
                    You already have <b>Monthly review — August</b> · Revenue · this month.
                  </div>
                  <div style={s`display:flex;gap:7px;flex-shrink:0`}>
                    <button
                      onClick={app.onDedupOpen}
                      style={s`font-size:13px;font-weight:600;color:var(--surface);background:var(--caution-dot);border:1px solid var(--caution-dot);border-radius:7px;padding:5px 11px;cursor:pointer`}
                    >
                      Open it
                    </button>
                    <button
                      onClick={app.onDedupBuildNew}
                      style={s`font-size:13px;font-weight:600;color:var(--ink-2);background:var(--surface);border:1px solid var(--border);border-radius:7px;padding:5px 11px;cursor:pointer`}
                    >
                      Build a new one
                    </button>
                  </div>
                </div>
              )}

              {/* model context (used + available) */}
              <div style={s`margin-top:14px;border:1px solid var(--accent-bd);border-radius:11px;background:var(--accent-wash);overflow:hidden`}>
                <button
                  onClick={app.onToggleModelCollapse}
                  style={s`width:100%;display:flex;align-items:center;justify-content:space-between;gap:8px;padding:10px 13px;border:none;border-bottom:1px solid var(--accent-bd);background:var(--accent-bg);cursor:pointer`}
                >
                  <span style={s`font-size:13px;font-weight:700;color:var(--accent-deep)`}>
                    What I&apos;m working with — your Revenue model
                  </span>
                  <span style={s`font-size:13px;color:var(--accent)`}>{plan.modelToggleLabel}</span>
                </button>
                {plan.modelExpanded && (
                  <div style={s`padding:12px 13px`}>
                    {plan.modelGroups.map((mg) => (
                      <div key={mg.lab} style={s`margin-bottom:10px`}>
                        <div style={s`font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:var(--ink-2);margin-bottom:5px`}>{mg.lab}</div>
                        <div style={s`display:flex;flex-wrap:wrap;gap:5px`}>
                          {mg.tags.map((t) => (
                            <span
                              key={t.t}
                              style={s`font-size:13px;font-weight:600;border-radius:7px;padding:3px 8px;background:${t.bg};border:1px solid ${t.bd};color:${t.fg}`}
                            >
                              {t.t}
                            </span>
                          ))}
                        </div>
                      </div>
                    ))}
                    <div style={s`font-size:13px;color:var(--ink-2);display:flex;gap:14px;flex-wrap:wrap;margin-top:6px`}>
                      <span style={s`display:flex;align-items:center;gap:5px`}>
                        <span style={s`width:9px;height:9px;border-radius:3px;background:var(--accent-bg);border:1px solid var(--accent-bd)`} />
                        used in this plan
                      </span>
                      <span style={s`display:flex;align-items:center;gap:5px`}>
                        <span style={s`width:9px;height:9px;border-radius:3px;background:var(--surface);border:1px solid var(--border)`} />
                        available · ＋ tap to add
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {/* questions with reads / builds / confidence */}
              <div style={s`display:flex;align-items:center;gap:7px;margin:16px 0 9px`}>
                <span style={s`font-size:13px;font-weight:700;color:var(--ink)`}>Your answer, as questions</span>
                <span style={s`font-size:13px;color:var(--ink-2)`}>edit or add any</span>
              </div>
              {plan.questions.map((q) => (
                <div
                  key={q.q}
                  style={s`display:grid;grid-template-columns:64px 1fr;gap:11px;border:1px solid var(--border-2);border-radius:11px;padding:11px 12px;margin-bottom:8px;background:var(--surface)`}
                >
                  <span style={s`font-size:13px;letter-spacing:.02em;color:${q.tierFg};text-align:right;padding-top:2px;line-height:1.3`}>{q.tier}</span>
                  <div>
                    <div style={s`display:flex;align-items:center;gap:8px;flex-wrap:wrap`}>
                      <span style={s`font-size:13px;font-weight:600;color:var(--ink)`}>{q.q}</span>
                      <span style={s`font-size:11px;letter-spacing:.03em;text-transform:uppercase;color:${q.confFg};background:${q.confBg};border:1px solid ${q.confBd};border-radius:8px;padding:1px 6px`}>
                        {q.conf}
                      </span>
                    </div>
                    {q.isOutside && (
                      <div style={s`font-size:13px;color:var(--ink-2);margin-top:5px`}>{q.outside}</div>
                    )}
                    {q.reads && (
                      <>
                        <div style={s`display:flex;gap:8px;font-size:13px;color:var(--ink-2);margin-top:5px`}>
                          <span style={s`flex-shrink:0;width:44px;color:var(--ink-2);text-transform:uppercase;font-size:11px;letter-spacing:.05em;line-height:1.5`}>reads</span>
                          <span style={s`color:var(--accent);min-width:0`}>{q.reads}</span>
                        </div>
                        <div style={s`display:flex;gap:8px;font-size:13px;color:var(--ink-2);margin-top:3px`}>
                          <span style={s`flex-shrink:0;width:44px;color:var(--ink-2);text-transform:uppercase;font-size:11px;letter-spacing:.05em;line-height:1.5`}>builds</span>
                          <span style={s`color:var(--pos);min-width:0`}>{q.builds}</span>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              ))}
              <div style={s`font-size:13px;font-weight:600;color:var(--ink-2);border:1px dashed var(--border);border-radius:9px;padding:9px 12px;text-align:center`}>
                ＋ add a question…
              </div>
            </div>

            {/* footer */}
            <div style={s`display:flex;align-items:center;justify-content:space-between;gap:10px;padding:13px 20px;border-top:1px solid var(--border-2);background:var(--sunk)`}>
              <div style={s`display:flex;gap:12px;font-size:13px;color:var(--ink-2);flex-wrap:wrap`}>
                <span style={s`display:flex;align-items:center;gap:5px`}>
                  <span style={s`width:9px;height:9px;border-radius:3px;background:var(--pos-bg);border:1px solid var(--pos-bd)`} />
                  can answer
                </span>
                <span style={s`display:flex;align-items:center;gap:5px`}>
                  <span style={s`width:9px;height:9px;border-radius:3px;background:var(--caution-bg);border:1px solid var(--caution-bd)`} />
                  directional
                </span>
                <span style={s`display:flex;align-items:center;gap:5px`}>
                  <span style={s`width:9px;height:9px;border-radius:3px;background:var(--fill);border:1px solid var(--border)`} />
                  outside
                </span>
              </div>
              <div style={s`display:flex;gap:8px`}>
                <button
                  onClick={app.onCancelPlan}
                  style={s`font-size:13px;font-weight:600;color:var(--ink-2);background:var(--surface);border:1px solid var(--border);border-radius:9px;padding:8px 14px;cursor:pointer`}
                >
                  Cancel
                </button>
                <button
                  onClick={app.onRunPlan}
                  style={s`font-size:13px;font-weight:600;color:var(--surface);background:var(--accent);border:1px solid var(--accent);border-radius:9px;padding:8px 16px;cursor:pointer`}
                >
                  Build the view →
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
