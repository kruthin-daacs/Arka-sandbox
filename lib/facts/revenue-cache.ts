import { assembleRevenueFacts, type RevenueFacts } from "./revenue.ts";

type RevenueGraph = Parameters<typeof assembleRevenueFacts>[0];

interface CacheEntry {
  at: number;
  promise: Promise<RevenueFacts>;
}

const TTL_MS = 30_000;
const cache = new Map<string, CacheEntry>();

function graphKey(graph: RevenueGraph): string {
  const record = graph as {
    context_graph_id?: unknown;
    dcg_config?: {
      fromtime?: unknown;
      totime?: unknown;
      cadences?: unknown;
      goal_metric?: { name?: unknown } | null;
    };
  };
  const cfg = record.dcg_config ?? {};
  const cadence = Array.isArray(cfg.cadences) ? cfg.cadences.join(",") : "";
  return [
    typeof record.context_graph_id === "string" ? record.context_graph_id : "unknown",
    typeof cfg.fromtime === "string" ? cfg.fromtime : "",
    typeof cfg.totime === "string" ? cfg.totime : "",
    cadence,
    typeof cfg.goal_metric?.name === "string" ? cfg.goal_metric.name : "",
  ].join("|");
}

export function cachedAssembleRevenueFacts(graph: RevenueGraph): Promise<RevenueFacts> {
  const key = graphKey(graph);
  const now = Date.now();
  const hit = cache.get(key);
  if (hit && now - hit.at < TTL_MS) return hit.promise;

  const promise = assembleRevenueFacts(graph);
  cache.set(key, { at: now, promise });
  promise.catch(() => {
    if (cache.get(key)?.promise === promise) cache.delete(key);
  });
  return promise;
}
