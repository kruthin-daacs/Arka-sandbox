"use client";


import { PlatedSurface } from "@/components/plated/PlatedSurface";
import { s } from "@/lib/css";
import { useJudgedSurface } from "@/lib/useJudgedSurface";
import type { Workflow } from "@/lib/types";

const LABEL = s`font-size:11px;letter-spacing:.12em;text-transform:uppercase;color:var(--ink-2)`;

function Frame({
  children,
  head,
}: {
  children: React.ReactNode;
  head?: React.ReactNode;
}) {
  return (
    <div
      style={s`border:1px solid var(--border);border-radius:14px;background:var(--surface);padding:18px 20px;margin-bottom:22px`}
    >
      <div
        style={s`display:flex;align-items:baseline;gap:10px;margin-bottom:14px`}
      >
        <span style={LABEL}>Judged reading</span>
        {head}
      </div>
      {children}
    </div>
  );
}

export function JudgedReading({
  workflow,
  order,
}: {
  workflow: Workflow;
  order?: string[];
}) {
  const { state, reload } = useJudgedSurface(workflow, order);


  if (state.status === "idle") return null;

  if (state.status === "loading") {
    return (
      <Frame
        head={
          <span style={s`font-size:12px;color:var(--ink-3)`}>
            reading the model, assembling facts, judging…
          </span>
        }
      >
        <div
          style={s`display:flex;flex-direction:column;gap:10px;opacity:.55`}
        >
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              style={s`height:${i === 0 ? 46 : 30}px;border-radius:8px;background:var(--fill);animation:vFade .4s ease both`}
            />
          ))}
        </div>
      </Frame>
    );
  }

  if (state.status === "error") {
    return (
      <Frame
        head={
          <button
            onClick={reload}
            style={s`margin-left:auto;background:var(--fill);border:1px solid var(--border-2);border-radius:8px;padding:4px 10px;font-size:12px;color:var(--ink-2);cursor:pointer`}
          >
            Retry
          </button>
        }
      >
        <div style={s`font-size:13px;color:var(--ink-2);line-height:1.55`}>
          {state.reason}
        </div>
      </Frame>
    );
  }

  const { surface } = state;
  const rejected = state.status === "rejected";
  const unjudged = state.status === "unjudged";

  return (
    <Frame
      head={
        <>
          <span style={s`font-size:12px;color:var(--ink-3)`}>
            {surface.skill} · {surface.recipeId}
            {surface.attempts > 1 ? ` · ${surface.attempts} attempts` : ""}
          </span>
          <button
            onClick={reload}
            style={s`margin-left:auto;background:var(--fill);border:1px solid var(--border-2);border-radius:8px;padding:4px 10px;font-size:12px;color:var(--ink-2);cursor:pointer`}
          >
            Re-judge
          </button>
        </>
      }
    >
      {unjudged && (
        <div
          style={s`border:1px solid var(--border-2);background:var(--sunk);border-radius:10px;padding:12px 14px;font-size:13px;line-height:1.5;margin-bottom:16px`}
        >
          <strong>Figures only.</strong> No judgment was formed, so there is no
          wording to show. {state.status === "unjudged" ? state.reason : null}
        </div>
      )}

      <PlatedSurface plan={surface.plating} rejected={rejected} />

      {rejected && surface.verdict.errors.length > 0 && (
        <details style={s`margin-top:14px`}>
          <summary
            style={s`font-size:12px;color:var(--ink-2);cursor:pointer;user-select:none`}
          >
            {surface.verdict.errors.length} validator finding
            {surface.verdict.errors.length === 1 ? "" : "s"}
          </summary>
          <div
            style={s`margin-top:9px;display:flex;flex-direction:column;gap:5px`}
          >
            {surface.verdict.errors.map((f, i) => (
              <div
                key={i}
                style={s`font-size:12px;color:var(--ink-2);line-height:1.5`}
              >
                <span style={s`color:var(--neg)`}>[{f.slot}]</span>{" "}
                <strong>{f.code}</strong> — {f.message}
              </div>
            ))}
          </div>
        </details>
      )}
    </Frame>
  );
}
