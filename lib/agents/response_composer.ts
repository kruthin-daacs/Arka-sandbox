import {
  AGENT_CONTRACT_VERSION,
  AgentResponseSchema,
  contractMetadata,
  type AgentErrorCode,
  type AgentPlan,
  type AgentResponse,
  type JsonValue,
  type ToolResult,
  type ValidationResult,
} from "./contracts.ts";

export function composeAgentResponse({
  requestId,
  success,
  message,
  data,
  plan,
  toolResults = [],
  validation,
  error,
  durationMs,
  traceId,
}: {
  requestId: string;
  success: boolean;
  message: string;
  data?: JsonValue;
  plan?: AgentPlan;
  toolResults?: ToolResult[];
  validation?: ValidationResult;
  error?: { code: AgentErrorCode; message: string; hint?: string } | null;
  durationMs?: number;
  traceId?: string;
}): AgentResponse {
  return AgentResponseSchema.parse({
    contract_version: AGENT_CONTRACT_VERSION,
    request_id: requestId,
    success,
    message,
    data,
    plan,
    tool_results: toolResults,
    validation,
    error: error ?? null,
    metadata: contractMetadata({
      request_id: requestId,
      trace_id: traceId,
      source: "agent.response_composer",
      duration_ms: durationMs,
      created_at: new Date().toISOString(),
    }),
  });
}
