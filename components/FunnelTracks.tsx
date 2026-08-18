import { s } from "@/lib/css";
import type { deriveActFunnel, deriveActReviewFunnel } from "@/lib/derive";
import { SdkGap } from "./SdkGap";

type LevelTracks = ReturnType<typeof deriveActFunnel>;
type DeltaTracks = ReturnType<typeof deriveActReviewFunnel>;

/**
 * The activation funnel, split by motion — self-serve beside sales-led. Two
 * tracks side by side is the whole argument: a step that leaks on one track and
 * clears on the other is a path problem, not a product problem.
 *
 * `deltas` switches lens. Without it each step states its level; with it each
 * step also carries how its conversion moved, so the same bars answer "which
 * step moved?" rather than "where is the biggest leak?".
 */
export function FunnelTracks({
  tracks,
  deltas = false,
}: {
  tracks: DeltaTracks | LevelTracks;
  deltas?: boolean;
}) {
  /* An empty track list is a real state, not a bug: the delta lens needs a
     second period, which a context graph (one window) cannot supply. Say so
     rather than leaving a card with nothing in it. */
  if (tracks.length === 0) {
    return (
      <div style={s`font-size:13px;color:var(--ink-2);line-height:1.5`}>
        No funnel to compare over this window. A context graph stores one period,
        so a step-by-step comparison against the previous one needs the warehouse.
      </div>
    );
  }

  return (
    <div>
      <SdkGap
        label="no dual-track/delta funnel"
        reason="da-insight-sdk's FUNNEL renders a single ordered-stage funnel. It has no dual-track layout (self-serve beside sales-led) and its IChartConfig.funnel carries only {stages}, with nowhere to hang a per-step delta vs. last period. Rendering this through the SDK today would drop both."
      />
      <div style={s`display:flex;gap:12px;flex-wrap:wrap`}>
      {tracks.map((t) => (
        <div
          key={t.key}
          style={s`flex:1;min-width:240px;background:var(--surface);border:1px solid var(--border);border-radius:12px;padding:12px 13px`}
        >
          <div style={s`font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:var(--ink-2);margin-bottom:2px`}>
            {t.lab}
          </div>
          <div className="num" style={s`font-size:13px;color:${t.metaFg};margin-bottom:11px`}>{t.meta}</div>

          {t.steps.map((sp) => {
            const delta = deltas && "deltaFg" in sp ? sp : null;
            return (
              <div key={sp.name}>
                <div style={s`display:flex;align-items:center;gap:8px;margin-bottom:2px`}>
                  <div style={s`flex:1;min-width:0`}>
                    <div
                      style={s`height:24px;border-radius:5px;background:${sp.barBg};width:${sp.barW};min-width:${deltas ? "120px" : "96px"};display:flex;align-items:center;justify-content:space-between;gap:8px;padding:0 10px;color:var(--surface);font-size:12px;font-weight:600;overflow:hidden;white-space:nowrap`}
                    >
                      <span style={s`overflow:hidden;text-overflow:ellipsis`}>{sp.name}</span>
                      <span style={s`display:flex;align-items:center;gap:7px;flex-shrink:0`}>
                        {!!sp.drop && (
                          <span className="num" style={s`font-size:9px;background:rgba(15,20,26,.22);border-radius:4px;padding:1px 5px`}>
                            {sp.drop}
                          </span>
                        )}
                        <span className="num" style={s`font-size:11px;font-weight:500;opacity:.96`}>{sp.count}</span>
                      </span>
                    </div>
                  </div>
                  {delta?.delta && (
                    <span
                      className="num"
                      style={s`flex-shrink:0;width:58px;text-align:center;font-size:11px;font-weight:600;color:${delta.deltaFg};background:${delta.deltaBg};border:1px solid ${delta.deltaBd};border-radius:6px;padding:2px 0`}
                    >
                      {delta.delta}
                    </span>
                  )}
                </div>
                {sp.convAfter && (
                  <div
                    className="num"
                    style={s`font-size:11px;color:${sp.convFg};font-weight:${sp.convWt};padding:2px 0 3px 12px`}
                  >
                    <span style={s`opacity:.55;margin-right:5px`}>↓</span>
                    {sp.convAfter}
                    {sp.convMark}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ))}
      </div>
    </div>
  );
}
