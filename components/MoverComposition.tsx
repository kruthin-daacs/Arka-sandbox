"use client";

import { useEffect, useState } from "react";

import { cadenceFor, driversFor, slicesFor, windowFor } from "@/lib/data";
import { s } from "@/lib/css";
import { askAtom, cadenceToGrain } from "@/lib/skill/atoms";
import { splitOf, type MoverSplit } from "@/lib/composition";
import type { Workflow } from "@/lib/types";

/**
 * Each mover's split across the primary dimension — the recipe's
 * `composition-split`, and the one place a concentration becomes visible without
 * opening a Focus.
 *
 * WHAT USED TO BE HERE. `deriveSegComposition()`, which returned `[]`
 * unconditionally with a comment saying it "needs the contributor atom per
 * mover". So the block rendered nothing at all, silently — the surface's
 * `operation` slot was a waterfall and a legend with an empty grid under it. The
 * shape it returned was also fixed at three members (`smb` / `mid` / `ent`),
 * which is one workspace's segment list written into a type.
 *
 * It is the contributor atom, once per mover, grouped by whatever the graph names
 * as its primary dimension. Four queries for revenue, run in parallel, and any
 * one of them can fail without taking the others down — a mover with no split is
 * shown as a mover with no split, not as a missing row.
 *
 * These bars stay hand-rolled rather than moving to <InsightChart>: the SDK can
 * express a stack (`IConfig` carries `stackId`), but each mover here is its own
 * 100%-normalised bar rather than a series on shared axes, and a chart per mover
 * would be four resolvers for four numbers each.
 */
export function MoverComposition({ wf = "revenue" as Workflow }: { wf?: Workflow }) {
  const drivers = driversFor(wf);
  const dimension = slicesFor(wf)[0] ?? null;
  const win = windowFor(wf);
  const grain = cadenceToGrain(cadenceFor(wf));

  const [splits, setSplits] = useState<MoverSplit[] | null>(null);
  const from = win?.fromtime ?? null;
  const to = win?.totime ?? null;

  /* Keyed on everything the query depends on, so re-pointing the period refetches
     and switching workflow cannot show the previous one's splits. */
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
    /* `drivers` is derived from the payload each render, so it is a new array
       every time and cannot be a dependency — `key` carries what it depends on. */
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
