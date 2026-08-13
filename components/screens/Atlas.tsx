"use client";

import { s } from "@/lib/css";
import { deriveBands, deriveLevels } from "@/lib/derive";
import { useApp } from "@/lib/store";
import { useAnnotations } from "@/lib/useAnnotations";

/** Screen 1 — the whole business, top to bottom. Every altitude has openable nodes. */
export function Atlas() {
  const app = useApp();
  const annotations = useAnnotations();
  const bands = deriveBands(app.level);
  const levels = deriveLevels(app.level);

  return (
    <div
      style={s`max-width:1160px;margin:0 auto;padding:26px 26px 80px;animation:vFade .4s ease both`}
    >
      {/* first-run teaching header (shown once, never again) */}
      {app.firstRunAtlas && (
        <div
          style={s`display:flex;align-items:center;gap:12px;background:var(--accent-bg);border:1px solid var(--accent-bd);border-radius:13px;padding:13px 16px;margin-bottom:18px`}
        >
          <span
            style={s`position:relative;display:inline-flex;align-items:center;justify-content:center;width:14px;height:14px;flex-shrink:0`}
          >
            <span
              style={s`position:absolute;width:14px;height:14px;border-radius:50%;background:var(--accent);animation:locPulse 1.9s ease-out infinite`}
            />
            <span
              style={s`position:relative;width:9px;height:9px;border-radius:50%;background:var(--accent);box-shadow:0 0 0 2px var(--surface)`}
            />
          </span>
          <span style={s`font-size:14px;font-weight:600;color:var(--ink)`}>
            This is your business, top to bottom — pick where you work.
          </span>
        </div>
      )}

      {/* altitude breadcrumb + level selector */}
      <div
        style={s`display:flex;align-items:center;justify-content:space-between;margin-bottom:6px`}
      >
        <div style={s`display:flex;align-items:center;gap:9px`}>
          <span style={s`font-weight:700;font-size:19px;letter-spacing:-.02em`}>
            Atlas
          </span>
          <span style={s`color:var(--border)`}>·</span>
          <span style={s`color:var(--ink-2);font-size:14px`}>Tessera</span>
        </div>
        <div style={s`position:relative`}>
          <button
            onClick={app.onToggleLevelMenu}
            style={s`display:flex;align-items:center;gap:7px;background:var(--surface);border:1px solid var(--border);border-radius:8px;padding:7px 12px;font-size:13px;color:var(--ink);font-weight:500;cursor:pointer`}
          >
            <span
              style={s`font-size:11px;letter-spacing:.06em;color:var(--ink-2);text-transform:uppercase`}
            >
              standing
            </span>
            {app.level} <span style={s`color:var(--ink-2)`}>▾</span>
          </button>
          {app.levelMenu && (
            <div
              style={s`position:absolute;top:40px;right:0;z-index:30;background:var(--surface);border:1px solid var(--border);border-radius:10px;box-shadow:var(--shadow-lg);padding:5px;min-width:180px;animation:panelIn .16s ease both`}
            >
              {levels.map((lv) => (
                <button
                  key={lv.name}
                  className="hov-row"
                  onClick={() => app.onPickLevel(lv.name)}
                  style={s`display:flex;align-items:center;gap:9px;width:100%;text-align:left;background:${lv.bg};border:none;border-radius:7px;padding:8px 11px;font-size:13px;color:${lv.fg};font-weight:${lv.weight};cursor:pointer`}
                >
                  <span
                    style={s`width:6px;height:6px;border-radius:50%;background:${lv.dot};flex-shrink:0`}
                  />
                  {lv.name}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Bands — nesting drawn between them */}
      {bands.map((b) => (
        <div key={b.altitude}>
          {/* how this band's nodes feed the altitude above (goal-of-one = input-of-next) */}
          {b.feedsUp && (
            <div
              style={s`display:flex;align-items:center;gap:10px;padding:11px 3px 7px`}
            >
              <span style={s`flex:1;height:1px;background:var(--border)`} />
              <span
                style={s`display:inline-flex;flex-direction:column;align-items:center;width:20px;flex-shrink:0`}
              >
                <span
                  style={s`width:1.5px;height:14px;background:var(--border-3)`}
                />
                <span
                  style={s`color:var(--ink-3);font-size:13px;line-height:1;margin-top:-2px`}
                >
                  ↑
                </span>
              </span>
              <span style={s`flex:1;height:1px;background:var(--border)`} />
            </div>
          )}

          <div
            data-band={b.altitude}
            style={s`margin-top:10px;background:${b.bandBg};border:1px solid ${b.bandBd};border-left:${b.bandRule};border-radius:14px;padding:12px 12px 14px;box-shadow:${b.bandShadow};scroll-margin-top:20px`}
          >
            {/* band header: altitude · one-word sense · standing marker */}
            <div
              style={s`display:flex;align-items:center;gap:10px;padding:0 3px 9px`}
            >
              <span
                style={s`font-size:11px;letter-spacing:.16em;color:${b.labelColor};text-transform:uppercase;font-weight:600`}
              >
                {b.altitude}
              </span>
              {b.standing && (
                <>
                  <span
                    style={s`position:relative;display:inline-flex;align-items:center;justify-content:center;width:12px;height:12px;flex-shrink:0`}
                  >
                    <span
                      style={s`position:absolute;width:12px;height:12px;border-radius:50%;background:var(--accent);animation:locPulse 1.9s ease-out infinite`}
                    />
                    <span
                      style={s`position:relative;width:8px;height:8px;border-radius:50%;background:var(--accent);box-shadow:0 0 0 2px var(--surface),var(--shadow-sm)`}
                    />
                  </span>
                  <span
                    style={s`font-size:11px;letter-spacing:.05em;text-transform:uppercase;color:var(--accent);background:var(--accent-bg);border:1px solid var(--accent-bd);border-radius:6px;padding:2px 8px`}
                  >
                    you&apos;re here
                  </span>
                </>
              )}
              <span style={s`height:1px;flex:1;background:var(--border)`} />
              {b.deferred && (
                <span
                  style={s`font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:var(--ink-2);border:1px solid var(--border);border-radius:6px;padding:2px 7px`}
                >
                  deferred
                </span>
              )}
            </div>

            <div
              style={s`display:grid;grid-template-columns:repeat(3,1fr);gap:10px`}
            >
              {b.nodes.map((n) => (
                <div
                  key={n.id}
                  style={s`background:${n.cardBg};border:1px solid ${n.border};border-radius:12px;padding:14px 15px;display:flex;flex-direction:column;gap:9px;box-shadow:${n.shadow}`}
                >
                  <div style={s`display:flex;align-items:flex-start;gap:9px`}>
                    <span
                      style={s`width:12px;height:12px;border-radius:50%;background:${n.dot};border:${n.dotBorder};box-shadow:${n.dotHalo};margin-top:4px;flex-shrink:0`}
                    />
                    <div style={s`flex:1;min-width:0`}>
                      {/* The node's emphasis is already carried by its own
                          weight, dot and halo — the "this loop" badge on top of
                          that was labelling what the card was already saying. */}
                      <div
                        style={s`display:flex;align-items:center;gap:7px;flex-wrap:wrap`}
                      >
                        <span
                          style={s`font-weight:700;font-size:14px;letter-spacing:-.01em;color:${n.nameFg}`}
                        >
                          {n.name}
                        </span>
                      </div>
                      <div
                        style={s`font-size:13px;color:${n.goalFg};margin-top:3px;line-height:1.45`}
                      >
                        {n.goal}
                      </div>
                    </div>
                  </div>

                  {annotations && (
                    <div
                      style={s`display:flex;align-items:center;gap:7px;flex-wrap:wrap`}
                    >
                      {n.family && (
                        <span
                          style={s`font-size:11px;letter-spacing:.05em;text-transform:uppercase;color:var(--ink-2);background:var(--fill);border-radius:6px;padding:2px 7px`}
                        >
                          {n.family}
                        </span>
                      )}
                      <span style={s`font-size:13px;color:var(--ink-2)`}>
                        {n.owner}
                      </span>
                      {n.pending && (
                        <span
                          style={s`font-size:11px;letter-spacing:.05em;text-transform:uppercase;color:var(--ink-2);border:1px dashed var(--border-3);border-radius:6px;padding:1px 6px`}
                        >
                          status pending
                        </span>
                      )}
                    </div>
                  )}

                  {n.openableShown && (
                    <button
                      className="hov-accent"
                      onClick={() => app.onOpenNode(n.id)}
                      style={s`margin-top:2px;align-self:flex-start;display:flex;align-items:center;gap:6px;background:var(--surface);border:1px solid var(--accent-bd);border-radius:8px;padding:6px 12px;color:var(--accent);font-weight:600;font-size:13px;cursor:pointer`}
                    >
                      Open <span style={s`font-size:13px`}>→</span>
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
