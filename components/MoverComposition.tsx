"use client";

import { useEffect, useState } from "react";

import { cadenceFor, driversFor, slicesFor, windowFor } from "@/lib/data";
import { s } from "@/lib/css";
import { askAtom, cadenceToGrain } from "@/lib/skill/atoms";
import { splitOf, type MoverSplit } from "@/lib/composition";
import type { Workflow } from "@/lib/types";


export function MoverComposition({ wf = "revenue" as Workflow }: { wf?: Workflow }) {
  const drivers = driversFor(wf);
  const dimension = slicesFor(wf)[0] ?? null;
  const win = windowFor(wf);
  const grain = cadenceToGrain(cadenceFor(wf));

  const [splits, setSplits] = useState<MoverSplit[] | null>(null);
  const from = win?.fromtime ?? null;
  const to = win?.totime ?? null;


  const key = `${wf}:${dimension}:${from}:${to}:${grain}`;

  useEffect(() => {
    if (!dimension || !from || !to || drivers.length === 0) {
      setSplits([]);
      return;
    }

    let live = true;
    setSplits(null);

    Promise.all(
      drivers.map(async (d) => {
        const result = await askAtom({
          insightType: "contributor",
          metric_name: d.id,
          dimension,
          timegrain: grain,
          fromtime: from,
          totime: to,
        });
        return splitOf(d, dimension, result);
      }),
    ).then((next) => {
      if (live) setSplits(next);
    });

    return () => {
      live = false;
    };

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  if (!dimension) {
    return (
      <Note>
        This graph declares no dimension to split by, so a mover cannot be broken
        down.
      </Note>
    );
  }

  if (splits === null) {
    return <Note>Reading each mover by {dimension}…</Note>;
  }

  if (!splits.length) {
    return <Note>This graph declares no movers to split.</Note>;
  }

  return (
    <div
      style={s`display:grid;grid-template-columns:repeat(2,1fr);gap:14px;margin-top:12px;padding-top:12px;border-top:1px solid var(--border-2)`}
    >
      {splits.map((m) => (
        <div key={m.metric}>
          <div
            style={s`display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:6px`}
          >
            <span style={s`font-size:13px;font-weight:600;color:var(--ink-2)`}>{m.label}</span>
            {m.lead && (
              <span
                style={s`font-size:11px;color:var(--ink-2);background:var(--fill);border:1px solid var(--border);border-radius:6px;padding:1px 6px`}
              >
                {m.lead}
              </span>
            )}
          </div>

          {m.parts.length > 0 ? (
            <>
              <div
                style={s`display:flex;height:8px;border-radius:3px;overflow:hidden;border:1px solid var(--border-2)`}
              >
                {m.parts.map((p) => (
                  <span key={p.label} style={s`width:${p.width};background:${p.fill}`} />
                ))}
              </div>
              <div className="num" style={s`font-size:11px;color:var(--ink-2);margin-top:5px`}>
                {m.sub}
              </div>
            </>
          ) : (
            <div style={s`font-size:12px;color:var(--ink-3);line-height:1.5`}>{m.note}</div>
          )}
        </div>
      ))}
    </div>
  );
}

function Note({ children }: { children: React.ReactNode }) {
  return (
    <div
      style={s`margin-top:12px;padding-top:12px;border-top:1px solid var(--border-2);font-size:12px;color:var(--ink-3);line-height:1.5`}
    >
      {children}
    </div>
  );
}
