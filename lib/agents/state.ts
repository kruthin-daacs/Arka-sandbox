import { AGENT_CONTRACT_VERSION, contractMetadata, type AgentContext, type UserRequest } from "./contracts.ts";
import { createTraceId } from "./observability.ts";

export interface AgentRuntimeLimits {
  maxSteps: number;
  timeoutMs: number;
  maxRetries: number;
}

export const DEFAULT_AGENT_LIMITS: AgentRuntimeLimits = {
  maxSteps: 1,
  timeoutMs: 30_000,
  maxRetries: 0,
};

export interface AgentRunState {
  contract_version: typeof AGENT_CONTRACT_VERSION;
  request: UserRequest;
  context: AgentContext;
  limits: AgentRuntimeLimits;
  startedAt: number;
  attempts: Record<string, number>;
  metadata: ReturnType<typeof contractMetadata>;
}

export function createAgentState({
  request,
  context,
  limits,
}: {
  request: UserRequest;
  context: AgentContext;
  limits?: Partial<AgentRuntimeLimits>;
}): AgentRunState {
  const traceId = request.metadata?.trace_id ?? context.metadata?.trace_id ?? createTraceId(request.request_id);
  return {
    contract_version: AGENT_CONTRACT_VERSION,
    request,
    context,
    limits: { ...DEFAULT_AGENT_LIMITS, ...limits },
    startedAt: Date.now(),
    attempts: {},
    metadata: contractMetadata({
      request_id: request.request_id,
      trace_id: traceId,
      source: "agent.orchestrator",
      created_at: new Date().toISOString(),
    }),
  };
}

export function recordAttempt(state: AgentRunState, stepId: string): number {
  const next = (state.attempts[stepId] ?? 0) + 1;
  state.attempts[stepId] = next;
  return next;
}

export function remainingMs(state: AgentRunState): number {
  return Math.max(0, state.limits.timeoutMs - (Date.now() - state.startedAt));
}
