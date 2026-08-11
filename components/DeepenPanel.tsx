"use client";

import { s } from "@/lib/css";
import { deriveDeepen } from "@/lib/derive";
import { useApp } from "@/lib/store";

export function DeepenPanel() {
  const app = useApp();
  const { title, chips } = deriveDeepen(app.selectedBlock);

  return (
    <div
      onClick={app.onCloseDeepen}
      style={s`position:fixed;inset:0;z-index:40;display:flex;justify-content:flex-end;background:rgba(15,20,26,.16);animation:ovIn .2s ease both`}
    >
      <div
        onClick={app.stop}
        style={s`width:390px;max-width:92vw;height:100%;background:var(--surface);border-left:1px solid var(--border);box-shadow:var(--shadow-panel);display:flex;flex-direction:column;animation:panelIn .22s ease both`}
      >
        <div style={s`padding:16px 18px;border-bottom:1px solid var(--border-2);display:flex;align-items:center;gap:10px`}>
          <div>
            <div style={s`font-size:11px;letter-spacing:.12em;text-transform:uppercase;color:var(--ink-2)`}>Ask about this</div>
            <div style={s`font-weight:700;font-size:14px;letter-spacing:-.01em;margin-top:2px`}>{title}</div>
          </div>
          <button
            onClick={app.onCloseDeepen}
            style={s`margin-left:auto;background:var(--fill);border:none;border-radius:8px;width:30px;height:30px;color:var(--ink-2);font-size:14px;cursor:pointer`}
          >
            ×
          </button>
        </div>

        <div style={s`flex:1;overflow:auto;padding:16px 18px;display:flex;flex-direction:column;gap:12px`}>
          <div style={s`font-size:13px;color:var(--ink-2)`}>
            A chip is a pre-written question — answers are scoped to this block and disappear when
            you close, unless you keep one.
          </div>

          <div style={s`display:flex;flex-direction:column;gap:8px`}>
            {chips.map((c) => (
              <button
                key={c.q}
                onClick={() => app.onAskChip(c.q)}
                style={s`display:flex;align-items:center;gap:9px;text-align:left;background:${c.bg};border:1px solid ${c.bd};border-radius:10px;padding:11px 13px;cursor:pointer`}
              >
                <span style={s`width:7px;height:7px;border-radius:50%;background:${c.dot};flex-shrink:0`} />
                <span style={s`font-size:14px;color:var(--ink);font-weight:500`}>{c.q}</span>
                {c.gated && (
                  <span style={s`margin-left:auto;font-size:11px;letter-spacing:.04em;text-transform:uppercase;color:var(--ink-2)`}>
                    status-gated
                  </span>
                )}
              </button>
            ))}
          </div>

          {app.deepAnswer && (
            <div style={s`background:var(--surface-2);border:1px solid var(--border-2);border-radius:12px;padding:14px 15px;animation:vFade .25s ease both`}>
              <div style={s`font-size:14px;color:var(--ink);line-height:1.55`}>{app.deepAnswer}</div>
              <div style={s`display:flex;align-items:center;gap:10px;margin-top:12px`}>
                <button
                  onClick={app.onPromote}
                  style={s`display:flex;align-items:center;gap:7px;background:var(--accent);color:var(--surface);border:none;border-radius:8px;padding:7px 13px;font-weight:600;font-size:13px;cursor:pointer`}
                >
                  Keep on this block
                </button>
                <span style={s`font-size:13px;color:var(--ink-2)`}>attaches to your view only</span>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
