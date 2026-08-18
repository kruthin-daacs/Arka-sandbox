"use client";

import { s } from "@/lib/css";
import { deriveDeepen } from "@/lib/derive";
import { useApp } from "@/lib/store";
import { Crafted } from "./Crafted";

export function DeepenPanel() {
  const app = useApp();
  const { title, chips, blurb } = deriveDeepen(
    app.selectedBlock,
    app.blockTitle,
  );

  return (
    <div
      onClick={app.onCloseDeepen}
      style={s`position:fixed;inset:0;z-index:40;display:flex;justify-content:flex-end;background:rgba(15,20,26,.16);animation:ovIn .2s ease both`}
    >
      <div
        onClick={app.stop}
        style={s`width:390px;max-width:92vw;height:100%;background:var(--surface);border-left:1px solid var(--border);box-shadow:var(--shadow-panel);display:flex;flex-direction:column;animation:panelIn .22s ease both`}
      >
        <div
          style={s`padding:16px 18px;border-bottom:1px solid var(--border-2);display:flex;align-items:center;gap:10px`}
        >
          <div>
            <div
              style={s`font-size:11px;letter-spacing:.12em;text-transform:uppercase;color:var(--ink-2)`}
            >
              Ask about this
            </div>
            <div
              style={s`font-weight:700;font-size:14px;letter-spacing:-.01em;margin-top:2px`}
            >
              {title}
            </div>
          </div>
          <button
            onClick={app.onCloseDeepen}
            style={s`margin-left:auto;background:var(--fill);border:none;border-radius:8px;width:30px;height:30px;color:var(--ink-2);font-size:14px;cursor:pointer`}
          >
            ×
          </button>
        </div>

        <div
          style={s`flex:1;overflow:auto;padding:16px 18px;display:flex;flex-direction:column;gap:12px`}
        >
          <div style={s`font-size:13px;color:var(--ink-2)`}>{blurb}</div>

          <div style={s`display:flex;flex-direction:column;gap:8px`}>
            {chips.map((c) => (
              <button
                key={c.q}
                onClick={() => app.onAskChip(c.q, c.atomType)}
                style={s`display:flex;align-items:center;gap:9px;text-align:left;background:${c.bg};border:1px solid ${c.bd};border-radius:10px;padding:11px 13px;cursor:pointer`}
              >
                <span
                  style={s`width:7px;height:7px;border-radius:50%;background:${c.dot};flex-shrink:0`}
                />
                <span
                  style={s`font-size:14px;color:var(--ink);font-weight:500`}
                >
                  {c.q}
                </span>
                {c.gated && (
                  <span
                    style={s`margin-left:auto;font-size:11px;letter-spacing:.04em;text-transform:uppercase;color:var(--ink-2)`}
                  >
                    status-gated
                  </span>
                )}
              </button>
            ))}
          </div>

          {/* The answer, written as it is answered. No "keep on this block" —
              pinning an answer back onto the surface was a second, weaker way
              of saying what a thread says properly, and it made the panel look
              like an editor. Ask, read, close. */}
          {app.deepAnswer && (
            <div
              style={s`background:var(--surface-2);border:1px solid var(--border-2);border-radius:12px;padding:14px 15px;animation:vFade .25s ease both`}
            >
              <div style={s`font-size:14px;color:var(--ink);line-height:1.55`}>
                <Crafted key={app.deepAnswer}>{app.deepAnswer}</Crafted>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
