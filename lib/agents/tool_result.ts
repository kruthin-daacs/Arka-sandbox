import {
  toolFailure,
  toolSuccess,
  type AgentErrorCode,
  type JsonValue,
  type ToolResult,
} from "./contracts.ts";
import { jsonish } from "./observability.ts";
import type { ApiFailure } from "../context/client.ts";

export function ok(data: unknown, source?: string): ToolResult {
  return toolSuccess(jsonish(data), source ? { source } : {});
}

export function fail(
  code: AgentErrorCode,
  message: string,
  options: { hint?: string; details?: unknown; source?: string } = {},
): ToolResult {
  return toolFailure(
    code,
    message,
    options.source ? { source: options.source } : {},
    {
      hint: options.hint,
      details: options.details === undefined ? undefined : jsonish(options.details),
    },
  );
}

export function contextFailure(result: ApiFailure, source?: string): ToolResult {
  return fail("QUERY_FAILED", result.error, {
    hint: result.hint,
    details: result as unknown as JsonValue,
    source,
  });
}
