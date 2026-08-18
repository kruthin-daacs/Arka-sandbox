"use client";

import { useEffect, useRef } from "react";

import { s } from "@/lib/css";
import { derivePlan } from "@/lib/derive";
import { useApp } from "@/lib/store";
import { Crafted } from "./Crafted";

/**
 * The build plan. Not a preview of a result — the editable object itself: a
 * numbered list of beats, in the order they will be built, which you can
 * reorder, drop from, and add to before anything is assembled.
 */
export function PlanOverlay() {
  const app = useApp();
  const plan = derivePlan(app);

  /* The picker opens below the ＋ button, which is the last thing in a body
     that clips at 64vh — inside a backdrop that scrolls too. Left alone it
     lands under the fold and the first click reads as "nothing happened".
     Walk up and scroll every ancestor that is actually clipping it, so the
     surface moves up far enough to show the whole pool. */
  const pickerRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!plan.beatPicker) return;
    const el = pickerRef.current;
    if (!el) return;
    const raf = requestAnimationFrame(() => {
      let moved = false;
      for (let p = el.parentElement; p; p = p.parentElement) {
        const oy = getComputedStyle(p).overflowY;
        if (oy !== "auto" && oy !== "scroll") continue;
        if (p.scrollHeight <= p.clientHeight + 1) continue;
        const box = el.getBoundingClientRect();
        const view = p.getBoundingClientRect();
        /* If it's taller than the room available, pin its top; otherwise
           bring its bottom edge in with a little breathing room. */
        const d =
          box.height > view.height
            ? box.top - view.top
            : box.bottom - view.bottom + 12;
        if (d > 0) {
          p.scrollTo({ top: p.scrollTop + d, behavior: "smooth" });
          moved = true;
        }
      }
      /* Nothing above it scrolls — let the document handle it. */
      if (!moved) el.scrollIntoView({ block: "nearest", behavior: "smooth" });
    });
    return () => cancelAnimationFrame(raf);
  }, [plan.beatPicker]);

  return (
    <div
      onClick={app.onCancelPlan}
      style={s`position:fixed;inset:0;z-index:45;display:flex;align-items:flex-start;justify-content:center;background:rgba(15,20,26,.30);padding:40px 24px;overflow:auto;overscroll-behavior:contain;animation:ovIn .2s ease both`}
    >
      <div
        onClick={app.stop}
        style={s`width:700px;max-width:100%;background:var(--surface);border-radius:16px;box-shadow:var(--shadow-panel);overflow:hidden;animation:sheetUp .28s cubic-bezier(.2,.8,.2,1) both`}
      >
        {/* header: type · lead · the generated title */}
        <div
          style={s`padding:16px 20px 14px;border-bottom:1px solid var(--border-2);background:var(--sunk)`}
        >
          <div
            style={s`display:flex;align-items:center;gap:9px;margin-bottom:9px`}
          >
            <span
              style={s`font-size:13px;font-weight:700;color:var(--accent);background:var(--accent-bg);border:1px solid var(--accent-bd);border-radius:8px;padding:3px 11px`}
            >
              {plan.typePill}
            </span>
            <span
              style={s`font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:var(--ink-2)`}
            >
              thread type
            </span>
            <button
              onClick={app.onCancelPlan}
              style={s`margin-left:auto;background:var(--fill);border:none;border-radius:8px;width:30px;height:30px;color:var(--ink-2);font-size:14px;cursor:pointer`}
            >
              ×
            </button>
          </div>
          <div
            style={s`font-size:19px;font-weight:700;letter-spacing:-.01em;color:var(--ink)`}
          >
            {plan.headline}
          </div>
          {/* The generated title, and nothing beside it. The ✎ renamed the
              thread rather than changing the plan, which put an edit control on
              the one line here that isn't editable. Renaming belongs to the
              thread, in the library, after it exists. */}
          <div
            style={s`font-size:13px;color:var(--ink-2);line-height:1.4;margin-top:8px`}
          >
            <Crafted key={plan.title}>{plan.title}</Crafted>
          </div>
        </div>

        {/* RESOLVING — beats land one by one, then the plan settles */}
        {plan.resolving && (
          <div style={s`padding:20px 22px 24px`}>
            <div
              style={s`display:flex;align-items:center;gap:9px;margin-bottom:16px`}
            >
              <span
                style={s`width:15px;height:15px;border:2px solid var(--accent-bd);border-top-color:var(--accent);border-radius:50%;display:inline-block;animation:vSpin .7s linear infinite`}
              />
              <span
                style={s`font-size:11px;letter-spacing:.07em;text-transform:uppercase;color:var(--accent)`}
              >
                working
              </span>
            </div>
            <div style={s`display:flex;flex-direction:column;gap:14px`}>
              {plan.resolveBeats.map((b) => (
                <div
                  key={b.t}
                  style={s`display:flex;gap:12px;opacity:${b.rowOp};transition:opacity .3s ease`}
                >
                  <span
                    className="num"
                    style={s`flex-shrink:0;width:20px;height:20px;border-radius:50%;background:${b.dotBg};border:1.5px solid ${b.dotBd};color:var(--surface);font-size:13px;font-weight:700;display:flex;align-items:center;justify-content:center;margin-top:1px;animation:${b.dotPulse}`}
                  >
                    {b.dotMark}
                  </span>
                  <div style={s`flex:1;min-width:0`}>
                    <div
                      style={s`font-size:14px;font-weight:${b.titleWt};color:${b.titleFg};letter-spacing:-.01em`}
                    >
                      {b.t}
                    </div>
                    {b.showRecipe && (
                      <div
                        style={s`font-size:13px;color:${b.recipeFg};margin-top:4px`}
                      >
                        <Crafted key={b.r}>{b.r}</Crafted>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {plan.settled && (
          <>
            <div
              style={s`padding:16px 20px 18px;max-height:64vh;overflow:auto;overscroll-behavior:contain`}
            >
              {/* scope: editing any of these re-plans the thread */}
              <div
                style={s`display:flex;align-items:center;gap:9px;flex-wrap:wrap;margin-bottom:12px`}
              >
                {plan.scopeChips.map((c) => (
                  <div key={c.k} style={s`position:relative`}>
                    <button
                      onClick={
                        c.menu ? () => app.onToggleScopeMenu(c.k) : undefined
                      }
                      style={s`display:flex;align-items:center;gap:7px;background:var(--surface);border:1px solid var(--border);border-radius:9px;padding:7px 11px;cursor:${c.cursor}`}
                    >
                      <span
                        style={s`font-size:11px;letter-spacing:.05em;text-transform:uppercase;color:var(--ink-2)`}
                      >
                        {c.label}
                      </span>
                      <span
                        style={s`font-size:13px;font-weight:600;color:var(--ink)`}
                      >
                        {c.v}
                      </span>
                      {c.menu && (
                        <span style={s`color:var(--ink-2);font-size:13px`}>
                          ▾
                        </span>
                      )}
                    </button>
                    {c.open && (
                      <div
                        style={s`position:absolute;top:38px;left:0;z-index:6;background:var(--surface);border:1px solid var(--border);border-radius:9px;box-shadow:var(--shadow-lg);padding:5px;min-width:200px;animation:panelIn .16s ease both`}
                      >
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
                <span
                  style={s`font-size:13px;color:var(--accent);background:var(--accent-bg);border:1px solid var(--accent-bd);border-radius:10px;padding:3px 9px`}
                >
                  ← edit these = re-plan
                </span>
              </div>

              {/* semantic model scope — what the plan is allowed to draw on.
                  It sits above the beats because it is the ground they stand
                  on: read what this workflow knows, then read what will be
                  built from it. Collapsed by default; the beats are the point. */}
              <div
                style={s`margin-bottom:12px;border:1px solid var(--accent-bd);border-radius:11px;background:var(--accent-wash);overflow:hidden`}
              >
                <button
                  onClick={app.onToggleModelCollapse}
                  style={s`width:100%;display:flex;align-items:center;justify-content:space-between;gap:8px;padding:10px 13px;border:none;background:var(--accent-bg);cursor:pointer`}
                >
                  <span
                    style={s`font-size:13px;font-weight:700;color:var(--accent-deep)`}
                  >
                    {plan.modelScopeLabel}
                  </span>
                  <span style={s`font-size:13px;color:var(--accent)`}>
                    {plan.modelToggleLabel}
                  </span>
                </button>
                {plan.modelExpanded && (
                  <div
                    style={s`padding:12px 13px;border-top:1px solid var(--accent-bd)`}
                  >
                    {plan.modelGroups.map((mg) => (
                      <div key={mg.lab} style={s`margin-bottom:10px`}>
                        <div
                          style={s`font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:var(--ink-2);margin-bottom:5px`}
                        >
                          {mg.lab}
                        </div>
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
                    <div
                      style={s`font-size:13px;color:var(--ink-2);display:flex;gap:14px;flex-wrap:wrap;margin-top:6px`}
                    >
                      <span style={s`display:flex;align-items:center;gap:5px`}>
                        <span
                          style={s`width:9px;height:9px;border-radius:3px;background:var(--accent-bg);border:1px solid var(--accent-bd)`}
                        />
                        used by these beats
                      </span>
                      <span style={s`display:flex;align-items:center;gap:5px`}>
                        <span
                          style={s`width:9px;height:9px;border-radius:3px;background:var(--surface);border:1px solid var(--border)`}
                        />
                        available to add
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {/* dedup banner · only when a thread like this already exists.
                  Continue with the one you have, or say you meant a new one. */}
              {plan.dedupShow && (
                <div
                  style={s`display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:12px;padding:10px 13px;border:1.5px dashed var(--caution-dot);background:var(--caution-bg);border-radius:11px`}
                >
                  <div
                    style={s`font-size:13px;color:var(--ink);line-height:1.35`}
                  >
                    You already have <b>{plan.dedupTitle}</b> · Revenue · this
                    month.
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

              {/* the beats, in build order */}
              {plan.beatRows.map((b) => (
                <div
                  key={b.q}
                  style={s`display:flex;align-items:flex-start;gap:12px;border:1px solid var(--border-2);border-radius:11px;padding:12px 13px;margin-bottom:8px;background:var(--surface)`}
                >
                  <span
                    className="num"
                    style={s`flex-shrink:0;width:24px;height:24px;border-radius:7px;background:var(--ink);color:var(--surface);display:flex;align-items:center;justify-content:center;font-size:13px;font-weight:600`}
                  >
                    {b.n}
                  </span>
                  <div style={s`flex:1;min-width:0`}>
                    <div
                      style={s`font-size:14px;font-weight:600;color:var(--ink);letter-spacing:-.01em`}
                    >
                      {b.q}
                    </div>
                    <div
                      style={s`display:flex;gap:7px;flex-wrap:wrap;align-items:center;margin-top:6px;font-size:13px`}
                    >
                      <span style={s`color:var(--accent)`}>
                        reads {b.reads}
                      </span>
                      <span style={s`color:var(--border-3)`}>→</span>
                      <span style={s`color:var(--pos)`}>builds {b.builds}</span>
                      <span
                        style={s`font-size:11px;color:var(--accent);background:var(--accent-bg);border:1px solid var(--accent-bd);border-radius:6px;padding:1px 7px`}
                      >
                        {b.atom}
                      </span>
                    </div>
                  </div>
                  <div
                    style={s`display:flex;align-items:center;gap:2px;flex-shrink:0`}
                  >
                    <button
                      onClick={() => app.onBeatUp(b.i)}
                      disabled={b.isFirst}
                      title="move up"
                      style={s`width:26px;height:26px;border:1px solid var(--border);background:var(--surface);border-radius:7px;color:${b.upFg};font-size:13px;cursor:pointer`}
                    >
                      ↑
                    </button>
                    <button
                      onClick={() => app.onBeatDown(b.i)}
                      disabled={b.isLast}
                      title="move down"
                      style={s`width:26px;height:26px;border:1px solid var(--border);background:var(--surface);border-radius:7px;color:${b.downFg};font-size:13px;cursor:pointer`}
                    >
                      ↓
                    </button>
                    {b.canRemove && (
                      <button
                        onClick={() => app.onBeatRemove(b.i)}
                        title="remove"
                        style={s`width:26px;height:26px;border:1px solid var(--border);background:var(--surface);border-radius:7px;color:var(--ink-2);font-size:14px;cursor:pointer`}
                      >
                        ×
                      </button>
                    )}
                  </div>
                </div>
              ))}

              {plan.hasAddable && (
                <>
                  <button
                    onClick={(e) => app.onToggleBeatPicker(e)}
                    style={s`width:100%;font-size:13px;font-weight:600;color:var(--ink-2);border:1px dashed var(--border);border-radius:9px;padding:10px 12px;background:var(--surface);cursor:pointer`}
                  >
                    ＋ add a beat
                  </button>
                  {plan.beatPicker && (
                    <div
                      ref={pickerRef}
                      style={s`margin-top:8px;border:1px solid var(--border);border-radius:11px;overflow:hidden;animation:panelIn .16s ease both`}
                    >
                      {plan.addablePool.map((a) => (
                        <button
                          key={a.q}
                          className="hov-row"
                          onClick={() => app.onAddBeat(a.q)}
                          style={s`display:block;width:100%;text-align:left;background:var(--surface);border:none;border-bottom:1px solid var(--border-2);padding:10px 13px;cursor:pointer`}
                        >
                          <div
                            style={s`font-size:13px;font-weight:600;color:var(--ink)`}
                          >
                            {a.q}
                          </div>
                          <div
                            style={s`font-size:11px;color:var(--ink-2);margin-top:2px`}
                          >
                            reads {a.reads} → builds {a.builds}
                          </div>
                        </button>
                      ))}
                      {plan.addableHidden > 0 && (
                        <button
                          className="hov-row"
                          onClick={(e) => app.onShowAllBeats(e)}
                          style={s`display:block;width:100%;text-align:left;background:var(--surface-2);border:none;padding:9px 13px;cursor:pointer;font-size:12px;font-weight:600;color:var(--ink-2)`}
                        >
                          {plan.addableMoreLabel}
                        </button>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>

            {/* footer */}
            <div
              style={s`display:flex;align-items:center;justify-content:flex-end;gap:8px;padding:13px 20px;border-top:1px solid var(--border-2);background:var(--sunk)`}
            >
              <button
                onClick={app.onCancelPlan}
                style={s`font-size:13px;font-weight:600;color:var(--ink-2);background:var(--surface);border:1px solid var(--border);border-radius:9px;padding:8px 14px;cursor:pointer`}
              >
                Cancel
              </button>
              <button
                onClick={app.onRunPlan}
                style={s`font-size:13px;font-weight:600;color:var(--surface);background:var(--make);border:1px solid var(--make);border-radius:9px;padding:8px 16px;cursor:pointer`}
              >
                Confirm &amp; run →
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
