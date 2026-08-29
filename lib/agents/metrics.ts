import { readAgentRunTraces, type AgentRunTrace } from "./observability.ts";

export interface AgentDashboardMetrics {
  total_requests: number;
  routing_accuracy: number | null;
  tool_failure_rate: number | null;
  validation_failure_rate: number | null;
  clarification_rate: number | null;
  average_latency: number | null;
  cost_per_request: number | null;
}

function rate(count: number, total: number): number | null {
  return total > 0 ? count / total : null;
}

function average(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

export function dashboardMetricsFromTraces(traces: AgentRunTrace[]): AgentDashboardMetrics {
  const total = traces.length;
  const routed = traces.filter((trace) => Boolean(trace.selected_skill));
  const routeSucceeded = routed.filter((trace) => trace.final_response?.success).length;
  const toolCalls = traces.flatMap((trace) => trace.final_response?.tool_results ?? []);
  const toolFailures = toolCalls.filter((result) => !result.success).length;
  const validationFailures = traces.filter((trace) => trace.validation_result?.valid === false).length;
  const clarifications = traces.filter((trace) => trace.clarification_requested).length;
  const latencies = traces
    .map((trace) => trace.latency)
    .filter((value): value is number => typeof value === "number" && Number.isFinite(value));
  const costs = traces
    .map((trace) => trace.cost_per_request)
    .filter((value): value is number => typeof value === "number" && Number.isFinite(value));

  return {
    total_requests: total,
    routing_accuracy: routed.length > 0 ? routeSucceeded / routed.length : null,
    tool_failure_rate: rate(toolFailures, toolCalls.length),
    validation_failure_rate: rate(validationFailures, total),
    clarification_rate: rate(clarifications, total),
    average_latency: average(latencies),
    cost_per_request: average(costs),
  };
}

export async function loadAgentDashboardMetrics(limit = 500): Promise<AgentDashboardMetrics> {
  return dashboardMetricsFromTraces(await readAgentRunTraces(limit));
}
