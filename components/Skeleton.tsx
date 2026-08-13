import { s } from "@/lib/css";

/**
 * The shape of a block before it has been built.
 *
 * Each shape is a ghost of a specific block on a specific screen — a metric
 * card has a big number's worth of height, a bridge has a chart's worth, a
 * worklist has three rows. That is the whole point: when the real block lands,
 * nothing moves. A generic grey rectangle would make the screen jump twice
 * (once to reserve, once to correct) and would tell the reader nothing about
 * what is coming.
 */
export type SkeletonShape =
  "read" | "metric" | "chart" | "rows" | "funnel" | "row" | "thin";

const CARD =
  "background:var(--surface);border:1px solid var(--border);border-radius:14px";

function bar(w: string, h = 10) {
  return s`display:block;width:${w};height:${h}px`;
}

/** A stack of pending text lines. */
function Lines({
  widths,
  h = 10,
  gap = 9,
}: {
  widths: string[];
  h?: number;
  gap?: number;
}) {
  return (
    <div style={s`display:flex;flex-direction:column;gap:${gap}px`}>
      {widths.map((w, i) => (
        <span key={i} className="sk" style={bar(w, h)} />
      ))}
    </div>
  );
}

export function Skeleton({ shape }: { shape: SkeletonShape }) {
  if (shape === "read") {
    /* the synthesized read: a status pill, a headline, a line of prose, an action */
    return (
      <div
        style={s`${CARD};border-left:3px solid var(--border-3);padding:16px 18px`}
      >
        <span
          className="sk"
          style={s`display:block;width:92px;height:9px;margin-bottom:13px`}
        />
        <Lines widths={["82%", "64%"]} h={13} />
        <span
          className="sk"
          style={s`display:block;width:132px;height:31px;border-radius:8px;margin-top:14px`}
        />
      </div>
    );
  }

  if (shape === "metric") {
    /* a level and its guardrails */
    return (
      <div style={s`${CARD};padding:18px 20px`}>
        <span
          className="sk"
          style={s`display:block;width:118px;height:9px;margin-bottom:14px`}
        />
        <span
          className="sk"
          style={s`display:block;width:210px;height:30px;margin-bottom:12px`}
        />
        <span
          className="sk"
          style={s`display:block;width:58%;height:10px;margin-bottom:16px`}
        />
        <div style={s`display:flex;gap:8px;flex-wrap:wrap`}>
          {["148px", "104px", "132px"].map((w) => (
            <span
              key={w}
              className="sk"
              style={s`display:block;width:${w};height:31px;border-radius:9px`}
            />
          ))}
        </div>
      </div>
    );
  }

  if (shape === "chart") {
    /* the movement bridge, with the mover columns it will draw */
    return (
      <div
        style={s`background:var(--sunk);border:1px solid var(--border);border-radius:14px;padding:16px 18px`}
      >
        <span
          className="sk"
          style={s`display:block;width:106px;height:11px;margin-bottom:18px`}
        />
        <div
          style={s`display:flex;align-items:flex-end;justify-content:space-between;gap:12px;height:170px`}
        >
          {[74, 30, 24, 14, 20, 82].map((h, i) => (
            <span
              key={i}
              className="sk"
              style={s`display:block;flex:1;height:${h}%;border-radius:4px`}
            />
          ))}
        </div>
        <div
          style={s`display:grid;grid-template-columns:repeat(2,1fr);gap:12px;margin-top:18px`}
        >
          {[0, 1, 2, 3].map((i) => (
            <div key={i} style={s`display:flex;flex-direction:column;gap:7px`}>
              <span className="sk" style={bar("42%", 9)} />
              <span className="sk" style={bar("100%", 8)} />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (shape === "rows") {
    /* the worklist: a header and the rows under it */
    return (
      <div
        /* No align-self: the Revenue grid already starts its cells, and in the
           Activation column a shrink-to-fit ghost would be a narrow sliver. */
        style={s`${CARD};border-top:2px solid var(--border-3)`}
      >
        <div
          style={s`padding:15px 17px 13px;border-bottom:1px solid var(--border-2)`}
        >
          <span className="sk" style={bar("58%", 11)} />
        </div>
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            style={s`padding:14px 16px;border-bottom:1px solid var(--fill);display:flex;flex-direction:column;gap:9px`}
          >
            <span className="sk" style={bar("46%", 10)} />
            <span className="sk" style={bar("84%", 9)} />
            <span
              className="sk"
              style={s`display:block;width:96px;height:28px;border-radius:8px`}
            />
          </div>
        ))}
      </div>
    );
  }

  if (shape === "funnel") {
    /* two motions, six steps each */
    return (
      <div
        style={s`background:var(--sunk);border:1px solid var(--border);border-radius:14px;padding:16px 18px`}
      >
        <span
          className="sk"
          style={s`display:block;width:132px;height:11px;margin-bottom:16px`}
        />
        <div
          style={s`display:grid;grid-template-columns:repeat(2,1fr);gap:16px`}
        >
          {[0, 1].map((track) => (
            <div
              key={track}
              style={s`background:var(--surface);border:1px solid var(--border-2);border-radius:11px;padding:14px 15px;display:flex;flex-direction:column;gap:11px`}
            >
              <span className="sk" style={bar("62%", 9)} />
              {["100%", "94%", "72%", "58%", "44%", "30%"].map((w, i) => (
                <span
                  key={i}
                  className="sk"
                  style={s`display:block;width:${w};height:19px;border-radius:5px`}
                />
              ))}
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (shape === "thin") {
    /* a footnote row */
    return (
      <div
        style={s`background:var(--sunk);border:1px solid var(--border);border-radius:14px;padding:13px 16px;display:flex;align-items:center;gap:11px`}
      >
        <span
          className="sk"
          style={s`display:block;width:24px;height:24px;border-radius:7px;flex-shrink:0`}
        />
        <span className="sk" style={bar("34%", 10)} />
      </div>
    );
  }

  /* "row" — one beat of a thread: its number, its question, its answer */
  return (
    <div style={s`${CARD};padding:16px 18px`}>
      <div
        style={s`display:flex;align-items:center;gap:11px;margin-bottom:14px`}
      >
        <span
          className="sk"
          style={s`display:block;width:24px;height:24px;border-radius:7px;flex-shrink:0`}
        />
        <span className="sk" style={bar("44%", 11)} />
      </div>
      <div style={s`padding-left:35px`}>
        <Lines widths={["30%", "72%"]} h={13} />
      </div>
    </div>
  );
}
