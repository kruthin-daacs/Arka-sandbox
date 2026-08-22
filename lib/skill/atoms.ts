"use client";


export interface AtomResult {
  data: unknown;
  error: string | null;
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

function num(value: unknown): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return String(value);
  const abs = Math.abs(value);
  if (abs > 0 && abs < 1) return `${(value * 100).toFixed(1)}%`;
  return value.toLocaleString(undefined, { maximumFractionDigits: 2 });
}


export function summarizeAtom(result: AtomResult): string {
  if (result.error) return result.error;

  const data = result.data;
  if (data === null || data === undefined) return "The atom returned nothing for this window.";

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
