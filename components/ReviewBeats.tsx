"use client";

import { s } from "@/lib/css";
import { deriveBuild } from "@/lib/derive";
import { deriveReviewBeats, type ReviewBeat } from "@/lib/review";
import { useApp } from "@/lib/store";
import { Block } from "@/components/Block";
import { Skeleton } from "@/components/Skeleton";

/**
 * A review thread's cards — one per step of the run that produced it.
 *
 * The order is the recipe's order and the count is the recipe's count, so a step
 * added to the skill file appears here without touching this component. Nothing
 * in this file decides what a thread contains.
 *
 * Every state a step can be in is drawn differently, because they are different
 * facts about the business and collapsing them is how a screen starts lying: a
 * step the service has not built is not a step that failed, and neither is a step
 * that ran against a window the warehouse has nothing for.
 */

const CARD = (accent: string) =>
  s`background:var(--surface);border:1px solid var(--border);border-left:3px solid ${accent};border-radius:14px;padding:16px 18px`;

const EYEBROW = s`font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:var(--ink-2);margin-bottom:10px;display:flex;align-items:baseline;gap:8px`;

function Figure({ beat }: { beat: ReviewBeat }) {
  const f = beat.figure;
  if (!f) return null;

  /* Colour follows GOOD/BAD, not up/down. A metric whose desired direction is
     down — churned_mrr, contracted_mrr — improves by falling, and painting that
     red because the number went down is the screen telling the reader the
     opposite of the truth. Where the graph declares no desired direction, the
     move is stated without colour rather than given a guessed one. */
  const dir =
    f.changeGood === true
      ? "var(--pos)"
      : f.changeGood === false
        ? "var(--neg)"
        : "var(--ink-2)";

  return (
    <div>
      <div style={s`display:flex;align-items:baseline;gap:14px;flex-wrap:wrap`}>
        <span className="num" style={s`font-size:30px;font-weight:600;letter-spacing:-.02em`}>
          {f.value}
        </span>
        {f.change && (
          <span className="num" style={s`font-size:14px;font-weight:600;color:${dir}`}>
            {f.change}
          </span>
        )}
      </div>
      {f.priorValue ? (
        <div style={s`font-size:13px;color:var(--ink-2);margin-top:6px`}>
          {f.priorLabel ? `${f.priorLabel}: ` : "prior period: "}
          <span className="num">{f.priorValue}</span>
        </div>
      ) : (
        /* One period is a real answer, and saying so beats leaving a blank where
           a comparison would be — the reader cannot otherwise tell whether the
           step declined to compare or the screen forgot to show it. */
        <div style={s`font-size:13px;color:var(--ink-3);margin-top:6px`}>
          this step returned one period, so it states no change
        </div>
      )}
    </div>
  );
}

function Rows({ beat }: { beat: ReviewBeat }) {
  const rows = beat.rows;
  if (!rows) return null;

  return (
    <div style={s`display:flex;flex-direction:column;gap:9px`}>
      {rows.map((r) => (
        <div key={r.label}>
          <div style={s`display:flex;align-items:baseline;gap:10px;margin-bottom:4px`}>
            <span style={s`font-size:13px;font-weight:600;flex:1;min-width:0`}>{r.label}</span>
            <span className="num" style={s`font-size:13px;font-weight:600`}>
              {r.value}
            </span>
            {r.share && (
              <span className="num" style={s`font-size:12px;color:var(--ink-2);width:52px;text-align:right`}>
                {r.share}
              </span>
            )}
          </div>
          {r.width && (
            <div style={s`height:6px;background:var(--sunk);border-radius:4px;overflow:hidden`}>
              <div style={s`height:100%;width:${r.width};background:var(--accent);border-radius:4px`} />
            </div>
          )}
        </div>
      ))}
      {!rows.some((r) => r.share) && rows.length > 1 && (
        /* Shares are withheld when the rows are mixed-sign: there is no honest
           denominator for "share of the total" when the total is a net of
           opposing movements. Bars still compare, so say why the % is absent. */
        <div style={s`font-size:12px;color:var(--ink-3);margin-top:2px;line-height:1.5`}>
          These rows move in both directions, so no share of the total is shown —
          the bars compare their sizes.
        </div>
      )}
    </div>
  );
}

function BeatCard({ beat, anim }: { beat: ReviewBeat; anim: string }) {
  const accent =
    beat.state === "ok"
      ? "var(--accent)"
      : beat.state === "pending"
        ? "var(--border-3)"
        : beat.state === "empty"
          ? "var(--border-3)"
          : "var(--neg)";

  const stateWord =
    beat.state === "pending" ? "not built yet" : beat.state === "failed" ? "did not run" : null;

  return (
    <Block
      id={`beat-${beat.n}`}
      title={beat.question}
      style={{ ...CARD(accent), animation: anim }}
    >
      <div style={EYEBROW}>
        <span style={s`color:var(--ink-3)`}>{beat.n}</span>
        <span style={s`flex:1;min-width:0;color:var(--ink-2)`}>{beat.question}</span>
        {stateWord && (
          <span style={s`color:var(--ink-3);letter-spacing:.06em`}>{stateWord}</span>
        )}
      </div>

      {beat.state === "ok" ? (
        <>
          <Figure beat={beat} />
          <Rows beat={beat} />
        </>
      ) : (
        <div style={s`font-size:14px;color:var(--ink-2);line-height:1.55`}>{beat.note}</div>
      )}

      {beat.reading && (
        <div
          style={s`margin-top:12px;padding-top:11px;border-top:1px solid var(--border);font-size:14px;color:var(--ink);line-height:1.55`}
        >
          {beat.reading}
        </div>
      )}

      {beat.readingMissing && (
        <div
          style={s`margin-top:12px;padding-top:11px;border-top:1px dashed var(--border-3);font-size:13px;color:var(--ink-3);line-height:1.5`}
        >
          The recipe asks this step for a written reading; the atom returned
          figures and no sentence. Nothing is written here rather than something
          composed on its behalf.
        </div>
      )}

      {beat.reads && (
        <div style={s`margin-top:10px;font-size:12px;color:var(--ink-3)`}>
          {beat.atom} · reads {beat.reads}
        </div>
      )}
    </Block>
  );
}

export function ReviewBeats() {
  const app = useApp();
  const run = app.skillRun;
  const build = deriveBuild("review", app.workflow, app.reveal);

  if (!run || run.status === "running") {
    /* Skeletons at the recipe's length, so the thread does not resize when the
       run lands — the count is known before the answers are. */
    return (
      <div style={s`display:flex;flex-direction:column;gap:12px`}>
        {Array.from({ length: Math.max(build.steps, 1) }, (_, i) => (
          <Skeleton key={i} shape="read" />
        ))}
      </div>
    );
  }

  if (run.status === "error" || run.error) {
    return (
      <div style={CARD("var(--neg)")}>
        <div style={EYEBROW}>Not read</div>
        <div style={s`font-size:14px;color:var(--ink-2);line-height:1.55`}>{run.error}</div>
        {run.hint && (
          <div style={s`font-size:13px;color:var(--ink-3);margin-top:8px;line-height:1.5`}>
            {run.hint}
          </div>
        )}
      </div>
    );
  }

  /* The order this thread's plan was confirmed in, when a plan built it. Absent
     for a thread reached by URL, which falls back to the recipe's order. */
  const beats = deriveReviewBeats(
    run.steps,
    app.workflow,
    app.beatOrder[`review:${app.workflow}`],
  );

  if (!beats.length) {
    return (
      <div style={CARD("var(--border-3)")}>
        <div style={EYEBROW}>Nothing to show</div>
        <div style={s`font-size:14px;color:var(--ink-2);line-height:1.55`}>
          The run completed and returned no steps. The skill this thread is built
          from declares none.
        </div>
      </div>
    );
  }

  return (
    <div style={s`display:flex;flex-direction:column;gap:12px`}>
      {beats.map((beat, i) =>
        build.at(i).shown ? (
          <BeatCard key={beat.key} beat={beat} anim={build.at(i).anim} />
        ) : (
          <Skeleton key={beat.key} shape="read" />
        ),
      )}
    </div>
  );
}
