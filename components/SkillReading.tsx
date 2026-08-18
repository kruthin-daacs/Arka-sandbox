"use client";

import { s } from "@/lib/css";
import { readingsOf, unimplementedOf, type SkillStep } from "@/lib/skill/run";
import { useApp } from "@/lib/store";

/**
 * What the skill run concluded — the "what does it mean" on a thread.
 *
 * This replaces a hardcoded "Not composed." paragraph on every thread. The
 * paragraph was accurate when nothing called `runSkill`; now the run happens, so
 * the screen reports what it actually got back.
 *
 * FOUR DISTINCT STATES, kept distinct on purpose. The old copy collapsed all of
 * them into one sentence, which meant a real failure and a service gap looked
 * identical:
 *
 *   running          — the run is in flight
 *   error            — the run failed, or no skill is declared for this thread
 *   no reading       — the run SUCCEEDED and wrote no conclusion (the common case)
 *   reading          — the service's own sentences, verbatim
 *
 * "no reading" is the one worth being careful about. Five of the six steps of the
 * review skill return figures with `reading: null` — only the funnel atom writes
 * an interpretation. So a green run legitimately yields one sentence, and
 * inventing prose for the other five is exactly what this app must not do.
 */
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
      {/* Which steps produced no conclusion is part of the answer — it says how
          complete the reading is, rather than implying these were all of them. */}
      {readings.length < run.steps.length && (
        <div style={s`font-size:12px;color:var(--ink-3);margin-top:4px;line-height:1.5`}>
          {readings.length} of {run.steps.length} steps wrote a conclusion
          {unimplemented.length > 0 && `; ${unimplemented.length} not built yet`}.
        </div>
      )}
    </div>
  );
}
