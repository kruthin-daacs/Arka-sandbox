"use client";

import { s } from "@/lib/css";
import { deriveBuild } from "@/lib/derive";
import { useApp } from "@/lib/store";

/**
 * What Arka is doing, while it is doing it.
 *
 * Deliberately not a card and not a progress bar: it sits inline above the
 * screen it is building, at the weight of a caption, and it leaves without
 * ceremony. A boxed "BUILDING 2/5" widget reads as machinery — a counter is a
 * thing you watch instead of the work. One breathing mark, the step in flight
 * written out, and a hairline that fills.
 *
 * The step names are real: each one is the block about to appear beneath it.
 */
export function BuildStatus() {
  const app = useApp();
  const build = deriveBuild(app.view, app.workflow, app.reveal);
  if (!build.building) return null;

  return (
    <div style={s`margin-bottom:16px;animation:vFade .3s ease both`}>
      <div style={s`display:flex;align-items:center;gap:10px`}>
        <span
          style={s`position:relative;display:inline-flex;align-items:center;justify-content:center;width:14px;height:14px;flex-shrink:0`}
        >
          <span
            style={s`position:absolute;inset:0;border-radius:50%;background:var(--accent);opacity:.18`}
          />
          <span
            style={s`position:relative;width:8px;height:8px;border-radius:50%;background:var(--accent);animation:orbPulse 1.4s ease-in-out infinite`}
          />
        </span>

        {/* The sentence lights up as it is worked on — the type itself is the
            indicator, so no second widget is needed to say "in progress". */}
        <span
          className="think"
          style={s`font-size:13px;font-weight:600;letter-spacing:-.01em`}
        >
          {build.current}
        </span>

        <span
          style={s`font-size:11px;letter-spacing:.09em;text-transform:uppercase;color:var(--ink-3);margin-left:auto;flex-shrink:0`}
        >
          building
        </span>
      </div>

      <span
        style={s`display:block;height:2px;border-radius:2px;background:var(--border-2);margin-top:9px;overflow:hidden`}
      >
        <span
          style={s`display:block;height:100%;width:${build.pct};background:var(--accent);border-radius:2px;transition:width .6s cubic-bezier(.4,0,.2,1)`}
        />
      </span>
    </div>
  );
}
