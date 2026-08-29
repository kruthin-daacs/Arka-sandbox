"use client";


import type { ReactNode } from "react";

import { s } from "@/lib/css";


export function Empty({ children }: { children: ReactNode }) {
  return (
    <div
      style={s`font-size:12.5px;color:var(--ink-3);line-height:1.5;padding:10px 12px;border:1px dashed var(--border-2);border-radius:8px;background:var(--sunk,transparent)`}
    >
      {children}
    </div>
  );
}

function Label({ children }: { children: ReactNode }) {
  return (
    <div
      style={s`font-family:var(--font-data);font-size:10px;letter-spacing:.1em;text-transform:uppercase;color:var(--ink-3);margin-bottom:6px`}
    >
      {children}
    </div>
  );
}

function fmt(value: unknown, unit?: unknown): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "—";
  const u = typeof unit === "string" ? unit : "";
  const n = Math.abs(value) >= 1000 ? value.toLocaleString("en-US", { maximumFractionDigits: 0 }) : String(Number(value.toFixed(2)));
  if (u === "usd") return `$${n}`;
  if (u === "%" || u === "percent") return `${n}%`;
  return n;
}

const pct = (v: unknown) =>
  typeof v === "number" && Number.isFinite(v) ? `${(v * 100).toFixed(1)}%` : "—";


export function GoalReadout({ data }: { data: unknown }) {
  const goal = (data ?? {}) as Record<string, unknown>;
  if (!goal.metric) return <Empty>FACTS carries no goal for this period.</Empty>;

  return (
    <div style={s`display:flex;align-items:baseline;gap:16px;flex-wrap:wrap`}>
      <div>
        <Label>{String(goal.metric)}</Label>
        <div style={s`font-size:30px;font-weight:700;letter-spacing:-.02em;font-variant-numeric:tabular-nums`}>
          {fmt(goal.value, goal.unit)}
        </div>
      </div>
      <div style={s`font-size:12.5px;color:var(--ink-2);line-height:1.6`}>
        <div>
          prior <strong style={s`font-variant-numeric:tabular-nums`}>{fmt(goal.prior, goal.unit)}</strong>
        </div>
        <div>
          target{" "}
          {goal.target === null || goal.target === undefined ? (
            <span style={s`color:var(--caution)`}>none authored</span>
          ) : (
            <strong style={s`font-variant-numeric:tabular-nums`}>{fmt(goal.target, goal.unit)}</strong>
          )}
        </div>
      </div>
    </div>
  );
}

const STATUS_COLOR: Record<string, string> = {
  nominal: "var(--pos)",
  watchful: "var(--caution)",
  critical: "var(--neg)",
};

export function GuardrailRow({ data }: { data: unknown }) {
  const rows = Array.isArray(data) ? (data as Record<string, unknown>[]) : [];
  if (rows.length === 0) return <Empty>No guardrails are declared on this graph.</Empty>;

  return (
    <div style={s`display:flex;gap:10px;flex-wrap:wrap`}>
      {rows.map((g) => {
        const status = typeof g.status === "string" ? g.status : null;
        return (
          <div
            key={String(g.name)}
            style={s`border:1px solid var(--border-2);border-radius:9px;padding:9px 12px;min-width:132px`}
          >
            <Label>{String(g.name)}</Label>
            <div style={s`font-size:16px;font-weight:650;font-variant-numeric:tabular-nums`}>
              {fmt(g.value, g.unit)}
            </div>
            <div style={s`font-size:11px;margin-top:3px;color:${status ? STATUS_COLOR[status] ?? "var(--ink-3)" : "var(--ink-3)"}`}>
              {status ?? "no threshold authored"}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function Spread({ data }: { data: unknown }) {
  if (!data) return null;
  return <Empty>Variance is flagged on the goal for this period.</Empty>;
}


export function Waterfall({ data }: { data: unknown }) {
  const rows = Array.isArray(data) ? (data as Record<string, unknown>[]) : [];
  if (rows.length === 0) return <Empty>FACTS records no movements for this period.</Empty>;

  return (
    <div style={s`overflow-x:auto`}>
      <table style={s`border-collapse:collapse;width:100%;font-size:13px;min-width:420px`}>
        <thead>
          <tr>
            {["movement", "value", "vs prior", ""].map((h) => (
              <th
                key={h}
                style={s`text-align:left;font-family:var(--font-data);font-size:10px;letter-spacing:.09em;text-transform:uppercase;color:var(--ink-3);font-weight:500;padding:7px 10px;border-bottom:1px solid var(--border-2)`}
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((m) => {
            const subtract = m.kind === "subtract";
            const prior = typeof m.prior_value === "number" ? m.prior_value : null;
            const value = typeof m.value === "number" ? m.value : null;
            const worse = subtract && prior !== null && value !== null && Math.abs(value) > Math.abs(prior);
            return (
              <tr key={String(m.name)}>
                <td style={s`padding:8px 10px;border-bottom:1px solid var(--border);font-weight:550`}>
                  {String(m.name)}
                </td>
                <td style={s`padding:8px 10px;border-bottom:1px solid var(--border);font-variant-numeric:tabular-nums;color:${subtract ? "var(--neg)" : "var(--pos)"}`}>
                  {subtract ? "−" : "+"}
                  {fmt(typeof m.value === "number" ? Math.abs(m.value) : m.value)}
                </td>
                <td style={s`padding:8px 10px;border-bottom:1px solid var(--border);font-variant-numeric:tabular-nums;color:var(--ink-2)`}>
                  {prior === null ? "—" : fmt(Math.abs(prior))}
                </td>
                <td style={s`padding:8px 10px;border-bottom:1px solid var(--border);font-size:11px;color:var(--ink-3)`}>
                  {worse ? "worsened" : ""}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function CompositionSplit({ data }: { data: unknown }) {
  const d = (data ?? {}) as Record<string, unknown>;
  const bySegment = (d.by_segment ?? null) as Record<string, number> | null;
  const base = (d.base_by_segment ?? null) as Record<string, number> | null;
  if (!bySegment) return <Empty>No per-segment split is recorded for this mover.</Empty>;

  const conc = (d.concentration ?? {}) as Record<string, unknown>;
  const entries = Object.entries(bySegment).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
  const total = entries.reduce((sum, [, v]) => sum + Math.abs(v), 0) || 1;

  return (
    <div>
      <Label>
        {String(d.mover)} by segment
        {typeof conc.over_index === "number" ? ` · over-index ${conc.over_index.toFixed(2)}` : ""}
      </Label>
      <div style={s`display:flex;flex-direction:column;gap:6px`}>
        {entries.map(([segment, value]) => {
          const share = Math.abs(value) / total;
          const weight = base?.[segment];
          return (
            <div key={segment} style={s`display:flex;align-items:center;gap:10px;font-size:12.5px`}>
              <div style={s`width:104px;flex-shrink:0;color:var(--ink-2)`}>{segment}</div>
              <div style={s`flex:1;height:8px;background:var(--fill);border-radius:4px;overflow:hidden`}>
                <div style={s`width:${(share * 100).toFixed(1)}%;height:100%;background:var(--accent)`} />
              </div>
              <div style={s`width:112px;flex-shrink:0;text-align:right;font-variant-numeric:tabular-nums;color:var(--ink-3)`}>
                {pct(share)} of mover
                {typeof weight === "number" ? ` · ${pct(weight)} of book` : ""}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function EntityLabels({ data }: { data: unknown }) {
  const base = (data ?? null) as Record<string, number> | null;
  if (!base || Object.keys(base).length === 0) return null;
  return (
    <div style={s`font-size:11.5px;color:var(--ink-3);display:flex;gap:12px;flex-wrap:wrap`}>
      {Object.entries(base).map(([segment, share]) => (
        <span key={segment}>
          {segment} {pct(share)}
        </span>
      ))}
    </div>
  );
}

export function TrendLine({ data }: { data: unknown }) {
  const series = (data ?? {}) as Record<string, { period: string; value: number }[]>;
  const names = Object.keys(series).filter((k) => Array.isArray(series[k]) && series[k].length > 0);
  if (names.length === 0) return <Empty>No trend series was captured for this period.</Empty>;

  return (
    <div style={s`display:flex;flex-direction:column;gap:14px`}>
      {names.map((name) => {
        const points = series[name];
        const values = points.map((p) => p.value).filter((v) => Number.isFinite(v));
        const max = Math.max(...values.map(Math.abs), 1);
        return (
          <div key={name}>
            <Label>{name}</Label>
            <div style={s`display:flex;align-items:flex-end;gap:3px;height:52px`}>
              {points.map((p) => (
                <div
                  key={p.period}
                  title={`${p.period}: ${fmt(p.value)}`}
                  style={s`flex:1;min-width:4px;height:${Math.max(2, (Math.abs(p.value) / max) * 100).toFixed(1)}%;background:var(--mark-base);border-radius:2px 2px 0 0`}
                />
              ))}
            </div>
            <div style={s`display:flex;justify-content:space-between;font-size:10px;color:var(--ink-3);margin-top:4px`}>
              <span>{points[0]?.period}</span>
              <span>{points[points.length - 1]?.period}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}


export function LeadingSignal({ data }: { data: unknown }) {
  if (data === null || data === undefined) return null;
  const d = data as Record<string, unknown>;
  const series = Array.isArray(d.series) ? (d.series as Record<string, unknown>[]) : [];
  const value = typeof d.value === "number" ? d.value : null;
  const prior = typeof d.prior === "number" ? d.prior : null;
  const delta = value !== null && prior !== null ? value - prior : null;

  return (
    <div style={s`border:1px solid var(--border-2);border-radius:9px;padding:11px 13px`}>
      <Label>
        leading{typeof d.leads === "string" ? ` · early signal for ${d.leads}` : ""}
      </Label>
      <div style={s`display:flex;align-items:baseline;gap:10px;flex-wrap:wrap`}>
        <span style={s`font-size:16px;font-weight:650;font-variant-numeric:tabular-nums`}>
          {fmt(d.value, d.unit)}
        </span>
        <span style={s`font-size:12px;color:var(--ink-2)`}>{String(d.name)}</span>
        {delta !== null && (
          <span style={s`font-size:12px;color:var(--ink-2);font-variant-numeric:tabular-nums`}>
            {delta >= 0 ? "+" : ""}
            {fmt(delta, d.unit)} vs prior
          </span>
        )}
      </div>
      <div style={s`font-size:11px;color:var(--ink-3);margin-top:4px`}>
        {series.length < 3
          ? `${series.length} point(s) recorded — too few to read a direction`
          : `${series.length} points recorded`}
      </div>
    </div>
  );
}


export function ActList({ data, fills }: { data: unknown; fills: Record<string, unknown> | null }) {
  const candidates = Array.isArray(data) ? (data as Record<string, unknown>[]) : [];
  const ranked = Array.isArray(fills?.ranked) ? (fills!.ranked as Record<string, unknown>[]) : [];

  if (candidates.length === 0) {
    return (
      <Empty>
        <strong>Under development.</strong> Ranking accounts for attention needs a per-entity
        risk signal — usage drop, seat limit, renewal date — and a value at risk. Those come
        from the ML signals layer, which is not in scope yet, so the intelligence backend has
        nowhere to declare them. This panel will fill in once those signals land. It is empty
        because the input does not exist, not because the period was quiet.
      </Empty>
    );
  }

  const order = ranked.length
    ? ranked
        .map((r) => candidates.find((c) => c.entity === r.entity))
        .filter((c): c is Record<string, unknown> => Boolean(c))
    : candidates;

  return (
    <div style={s`display:flex;flex-direction:column;gap:8px`}>
      {order.map((c) => {
        const verb = ranked.find((r) => r.entity === c.entity)?.verb;
        return (
          <div
            key={String(c.entity)}
            style={s`display:flex;align-items:center;gap:12px;border:1px solid var(--border-2);border-radius:9px;padding:10px 12px`}
          >
            <div style={s`font-weight:600;font-size:13px`}>{String(c.entity)}</div>
            <div style={s`font-size:12px;color:var(--ink-3)`}>{String(c.signal ?? "")}</div>
            <div style={s`margin-left:auto;font-size:12.5px;font-variant-numeric:tabular-nums`}>
              {fmt(c.value_at_risk, "usd")}
            </div>
            {typeof verb === "string" && (
              <div style={s`font-size:11px;font-family:var(--font-data);letter-spacing:.06em;text-transform:uppercase;color:var(--accent)`}>
                {verb}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

export function FlagCallout({ fills }: { fills: Record<string, unknown> | null }) {
  if (!fills) return <Empty>No judgment was made, so no flag was selected.</Empty>;

  const wonBy = typeof fills.won_by === "string" ? fills.won_by : "";
  const calm = wonBy === "calm";
  const line = typeof fills.one_liner === "string" ? fills.one_liner : "";

  return (
    <div
      style={s`border:1px solid ${calm ? "var(--border-2)" : "var(--caution-bd)"};background:${calm ? "transparent" : "var(--caution-bg)"};border-radius:11px;padding:14px 16px`}
    >
      <div style={s`display:flex;gap:10px;align-items:baseline;margin-bottom:6px`}>
        <span style={s`font-family:var(--font-data);font-size:10px;letter-spacing:.1em;text-transform:uppercase;color:var(--ink-3)`}>
          {calm ? "calm" : `won by ${wonBy}`}
        </span>
        {typeof fills.slot === "string" && (
          <span style={s`font-family:var(--font-data);font-size:10px;letter-spacing:.1em;text-transform:uppercase;color:var(--ink-3)`}>
            from {fills.slot}
          </span>
        )}
      </div>
      <div style={s`font-size:15px;line-height:1.5;font-weight:550`}>{line}</div>
    </div>
  );
}


export function MemberReadout({ data }: { data: unknown }) {
  const d = (data ?? {}) as Record<string, unknown>;
  const member = (d.member ?? null) as Record<string, unknown> | null;
  const peers = Array.isArray(d.peers) ? (d.peers as Record<string, unknown>[]) : [];
  if (!member) return <Empty>No member was named, so there is nothing to focus on.</Empty>;

  return (
    <div>
      <Label>{String(member.name)} · share of book</Label>
      <div style={s`font-size:26px;font-weight:700;letter-spacing:-.02em;font-variant-numeric:tabular-nums;margin-bottom:10px`}>
        {pct(member.share_of_base)}
        {typeof member.absolute === "number" && (
          <span style={s`font-size:13px;font-weight:400;color:var(--ink-3);margin-left:8px`}>
            {fmt(member.absolute, "usd")}
          </span>
        )}
      </div>
      <div style={s`display:flex;flex-direction:column;gap:5px`}>
        {peers.map((p) => (
          <div key={String(p.segment)} style={s`display:flex;align-items:center;gap:10px;font-size:12.5px`}>
            <div style={s`width:104px;flex-shrink:0;color:${p.is_subject ? "var(--ink)" : "var(--ink-3)"};font-weight:${p.is_subject ? "650" : "400"}`}>
              {String(p.segment)}
            </div>
            <div style={s`flex:1;height:7px;background:var(--fill);border-radius:4px;overflow:hidden`}>
              <div style={s`width:${((Number(p.share_of_base) || 0) * 100).toFixed(1)}%;height:100%;background:${p.is_subject ? "var(--accent)" : "var(--border-3)"}`} />
            </div>
            <div style={s`width:56px;flex-shrink:0;text-align:right;font-variant-numeric:tabular-nums;color:var(--ink-3)`}>
              {pct(p.share_of_base)}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}


export function TheoryStatement({ fills }: { fills: Record<string, unknown> | null }) {
  if (!fills) return <Empty>No theory was formed.</Empty>;
  return (
    <div style={s`display:flex;flex-direction:column;gap:8px`}>
      <div style={s`font-size:15px;line-height:1.5;font-weight:550`}>{String(fills.claim ?? "")}</div>
      <div style={s`font-size:13px;line-height:1.55;color:var(--ink-2)`}>{String(fills.mechanism ?? "")}</div>
      <Confidence value={fills.confidence} />
    </div>
  );
}

function Confidence({ value }: { value: unknown }) {
  const v = typeof value === "string" ? value : "unknown";
  const color = v === "high" ? "var(--pos)" : v === "medium" ? "var(--caution)" : "var(--ink-3)";
  return (
    <div style={s`font-family:var(--font-data);font-size:10px;letter-spacing:.1em;text-transform:uppercase;color:${color}`}>
      confidence {v}
    </div>
  );
}


export function ProbeTable({ data }: { data: unknown }) {
  const probes = Array.isArray(data) ? (data as Record<string, unknown>[]) : [];
  if (probes.length === 0) return <Empty>No probes were run.</Empty>;

  return (
    <div style={s`display:flex;flex-direction:column;gap:7px`}>
      {probes.map((p) => {
        const failed = p.rows === null || p.rows === undefined;
        const count = Array.isArray(p.rows) ? p.rows.length : 0;
        return (
          <div
            key={String(p.name)}
            style={s`border:1px solid ${failed ? "var(--neg-bd)" : "var(--border-2)"};border-radius:9px;padding:9px 12px`}
          >
            <div style={s`display:flex;gap:10px;align-items:baseline;flex-wrap:wrap`}>
              <span style={s`font-family:var(--font-data);font-size:12px;font-weight:550`}>{String(p.name)}</span>
              <span style={s`font-size:11px;color:${failed ? "var(--neg)" : "var(--pos)"}`}>
                {failed ? "failed" : `${count} row${count === 1 ? "" : "s"}`}
              </span>
            </div>
            <div style={s`font-size:12px;color:var(--ink-3);margin-top:3px;line-height:1.45`}>
              {String(p.intent ?? "")}
            </div>
            {failed && typeof p.error === "string" && (
              <div style={s`font-size:11px;color:var(--ink-3);margin-top:4px;font-family:var(--font-data)`}>
                {p.error}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

export function TestReadout({ data, fills }: { data: unknown; fills: Record<string, unknown> | null }) {
  const d = (data ?? {}) as Record<string, unknown>;
  const held = fills?.held;
  const verdict = held === true ? "held" : held === false ? "did not hold" : "untested";
  const color = held === true ? "var(--pos)" : held === false ? "var(--neg)" : "var(--caution)";

  return (
    <div style={s`display:flex;flex-direction:column;gap:8px`}>
      <div style={s`font-family:var(--font-data);font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:${color}`}>
        {verdict}
        {typeof d.confirming_probe === "string" ? ` · via ${d.confirming_probe}` : ""}
      </div>
      {fills && (
        <>
          <div style={s`font-size:13px;line-height:1.55;color:var(--ink-2)`}>{String(fills.how_tested ?? "")}</div>
          <div style={s`font-size:12.5px;line-height:1.55;color:var(--ink-3)`}>
            Would be falsified by: {String(fills.what_would_falsify ?? "—")}
          </div>
        </>
      )}
    </div>
  );
}

export function VerdictCallout({ fills }: { fills: Record<string, unknown> | null }) {
  if (!fills) return <Empty>The investigation produced no verdict.</Empty>;
  return (
    <div style={s`border:1px solid var(--accent-bd);background:var(--accent-bg);border-radius:11px;padding:14px 16px;display:flex;flex-direction:column;gap:8px`}>
      <div style={s`font-size:15px;line-height:1.5;font-weight:550`}>{String(fills.answer ?? "")}</div>
      <div style={s`font-size:13px;line-height:1.55;color:var(--ink-2)`}>{String(fills.so_what ?? "")}</div>
      <Confidence value={fills.confidence} />
    </div>
  );
}

export function SaveList({ fills }: { fills: Record<string, unknown> | null }) {
  const items = Array.isArray(fills?.items) ? (fills!.items as Record<string, unknown>[]) : [];
  if (items.length === 0) {
    return <Empty>Nothing was worth keeping from this investigation.</Empty>;
  }
  return (
    <div style={s`display:flex;flex-direction:column;gap:8px`}>
      {items.map((item, i) => (
        <div key={i} style={s`border-left:2px solid var(--border-2);padding-left:12px`}>
          <div style={s`font-size:13.5px;line-height:1.5`}>{String(item.what ?? "")}</div>
          <div style={s`font-size:12px;color:var(--ink-3);margin-top:2px;line-height:1.45`}>
            {String(item.why ?? "")}
          </div>
        </div>
      ))}
    </div>
  );
}


export type AtomProps = { data: unknown; fills: Record<string, unknown> | null };


export const ATOM_COMPONENTS: Record<string, (props: AtomProps) => ReactNode> = {
  "goal-readout": ({ data }) => <GoalReadout data={data} />,
  "guardrail-row": ({ data }) => <GuardrailRow data={data} />,
  spread: ({ data }) => <Spread data={data} />,
  waterfall: ({ data }) => <Waterfall data={data} />,
  "composition-split": ({ data }) => <CompositionSplit data={data} />,
  "entity-labels": ({ data }) => <EntityLabels data={data} />,
  "trend-line": ({ data }) => <TrendLine data={data} />,
  "leading-signal": ({ data }) => <LeadingSignal data={data} />,
  "act-list": ({ data, fills }) => <ActList data={data} fills={fills} />,
  "flag-callout": ({ fills }) => <FlagCallout fills={fills} />,
  "member-readout": ({ data }) => <MemberReadout data={data} />,
  "theory-statement": ({ fills }) => <TheoryStatement fills={fills} />,
  "probe-table": ({ data }) => <ProbeTable data={data} />,
  "test-readout": ({ data, fills }) => <TestReadout data={data} fills={fills} />,
  "verdict-callout": ({ fills }) => <VerdictCallout fills={fills} />,
  "save-list": ({ fills }) => <SaveList fills={fills} />,
};
