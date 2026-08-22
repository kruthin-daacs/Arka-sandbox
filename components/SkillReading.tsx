"use client";

import { s } from "@/lib/css";
import { readingsOf, unimplementedOf } from "@/lib/skill/run";
import { useApp } from "@/lib/store";


export function SkillReading({ expect }: { expect: string }) {
  const app = useApp();
  const run = app.skillRun;

  const label = s`font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:var(--ink-2);margin-bottom:8px`;
  const body = s`font-size:14px;color:var(--ink-2);line-height:1.55`;

  if (!run || run.status === "running") {
    return (
      <div>
        <div style={label}>What does it mean?</div>
        <div style={s`font-size:14px;color:var(--ink-3);line-height:1.55`}>
          Running the skill over {expect}…
        </div>
      </div>
    );
  }

  if (run.status === "error" || run.error) {
    return (
      <div>
        <div style={label}>Not read</div>
        <div style={body}>{run.error}</div>
      </div>
    );
  }

  const readings = readingsOf(run.steps);
  const unimplemented = unimplementedOf(run.steps);

  if (readings.length === 0) {
    return (
      <div>
        <div style={label}>No reading</div>
        <div style={body}>
          The run completed all {run.steps.length} steps and produced figures, but
          wrote no conclusion for any of them — the service returns a reading only
          for its funnel step. The charts above are those figures.
        </div>
        {unimplemented.length > 0 && (
          <div style={s`font-size:13px;color:var(--ink-3);margin-top:9px;line-height:1.5`}>
            {unimplemented.length} step
            {unimplemented.length === 1 ? " is" : "s are"} not built yet:{" "}
            {unimplemented.map((u) => u.question ?? u.atom).join("; ")}
          </div>
        )}
      </div>
    );
  }

  return (
    <div>
      <div style={label}>What does it mean?</div>
      {readings.map((step) => (
        <div key={step.step} style={s`margin-bottom:11px`}>
          {step.question && (
            <div
              style={s`font-size:13px;color:var(--ink-3);margin-bottom:3px;line-height:1.45`}
            >
              {step.question}
            </div>
          )}
          <div style={s`font-size:14px;color:var(--ink);line-height:1.55`}>
            {step.readingText}
          </div>
        </div>
      ))}
      {readings.length < run.steps.length && (
        <div style={s`font-size:12px;color:var(--ink-3);margin-top:4px;line-height:1.5`}>
          {readings.length} of {run.steps.length} steps wrote a conclusion
          {unimplemented.length > 0 && `; ${unimplemented.length} not built yet`}.
        </div>
      )}
    </div>
  );
}
