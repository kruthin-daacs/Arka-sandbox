"use client";

/**
 * Asking one question of the model, through /api/atoms/{query,materialize}.
 *
 * `query` computes; `materialize` computes AND persists, which is what promoting
 * an answer means — a promoted answer has to outlive the session, so it cannot
 * live only in React state.
 */

export interface AtomResult {
  data: unknown;
  error: string | null;
  /** The atom is in the catalogue but has no computation wired up yet. */
  pending?: boolean;
  insightType?: string;
  instanceId?: string;
}

export async function askAtom(
  input: {
    insightType?: string;
    atomId?: string;
    metric_name?: string;
    dimension?: string;
    timegrain?: string;
    fromtime: string;
    totime: string;
  },
  persist = false,
): Promise<AtomResult> {
  const path = persist ? "/api/atoms/materialize" : "/api/atoms/query";
  let response: Response;
  try {
    response = await fetch(path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(input),
      cache: "no-store",
    });
  } catch (error) {
    return { data: null, error: (error as Error).message };
  }

  if (!response.ok) {
    return { data: null, error: `${path} answered ${response.status}` };
  }

  try {
    const body = (await response.json()) as Record<string, unknown>;
    return {
      data: body.data ?? null,
      error: (body.error as string) ?? null,
      ...(body.pending ? { pending: true } : {}),
      ...(typeof body.insight_type === "string" ? { insightType: body.insight_type } : {}),
      ...(typeof body.instance_id === "string" ? { instanceId: body.instance_id } : {}),
    };
  } catch {
    return { data: null, error: `${path} returned a non-JSON body` };
  }
}

/**
 * A graph's declared cadence as the timegrain the mirror expects.
 *
 * Kept here rather than reusing `grainFor` from lib/insight/kinds.ts, which
 * returns da-insight-sdk's `TimeGrain` enum — importing that would pull the whole
 * chart SDK into the store for a three-way string mapping.
 */
export function cadenceToGrain(cadence: string | null): string {
  switch ((cadence ?? "").toLowerCase()) {
    case "daily":
      return "day";
    case "weekly":
      return "week";
    default:
      return "month";
  }
}

/** Formats a number the way the rest of the app does — terse, never padded. */
function num(value: unknown): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return String(value);
  const abs = Math.abs(value);
  if (abs > 0 && abs < 1) return `${(value * 100).toFixed(1)}%`;
  return value.toLocaleString(undefined, { maximumFractionDigits: 2 });
}

/**
 * Turn an atom result into a sentence for the deepening panel.
 *
 * MOST ATOMS RETURN NO PROSE. Only the funnel atom writes `h*_interpretation`;
 * summary, delta and contributor answer with bare rows. So this prefers the
 * service's own sentence when there is one and otherwise reports the figures
 * plainly, labelled as figures. It never narrates them — "activation slipped
 * because of self-serve" is a claim only the model may make.
 */
export function summarizeAtom(result: AtomResult): string {
  if (result.error) return result.error;

  const data = result.data;
  if (data === null || data === undefined) return "The atom returned nothing for this window.";

  /* The service's own reading, headline tier first. */
  if (!Array.isArray(data) && typeof data === "object") {
    const record = data as Record<string, unknown>;
    for (const key of ["h1_interpretation", "h2_interpretation", "h3_interpretation"]) {
      const text = record[key];
      if (typeof text === "string" && text.trim()) return text;
    }
  }

  const rows = Array.isArray(data) ? data : [data];
  if (rows.length === 0) return "The atom computed, and there was nothing in this window.";

  const first = rows[0] as Record<string, unknown>;
  const pairs = Object.entries(first)
    .filter(([k, v]) => v !== null && k !== "period" && k !== "fromtime" && k !== "totime")
    .map(([k, v]) => `${k.replace(/_/g, " ")} ${num(v)}`);

  if (pairs.length === 0) return "The atom computed, but every field came back empty.";

  return `${pairs.join(" · ")}${
    rows.length > 1 ? ` (and ${rows.length - 1} more period${rows.length > 2 ? "s" : ""})` : ""
  } — figures only; the service wrote no conclusion for this atom.`;
}
