import { AsyncLocalStorage } from "node:async_hooks";
import { appendFile, mkdir, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";

import type {
  AgentPlan,
  AgentResponse,
  JsonValue,
  ToolCall,
  ValidationResult,
} from "./contracts.ts";

export interface TokenUsage {
  input_tokens?: number;
  output_tokens?: number;
  total_tokens?: number;
}

export interface QueryTrace {
  trace_id: string;
  request_id?: string;
  method: string;
  path: string;
  generated_sql?: string | null;
  latency_ms: number;
  success: boolean;
  error_code?: string | null;
}

export interface AgentRunTrace {
  schema_version: "agent-observability/v1";
  trace_id: string;
  request_id: string;
  user_prompt: string;
  detected_intent: string | null;
  selected_skill: string | null;
  agent_plan: AgentPlan | null;
  tool_calls: ToolCall[];
  generated_sql: string[];
  validation_result: ValidationResult | null;
  final_response: AgentResponse | null;
  latency: number;
  token_usage: TokenUsage | null;
  error_code: string | null;
  confidence: number | null;
  cost_per_request: number | null;
  clarification_requested: boolean;
  created_at: string;
}

interface TraceContext {
  trace_id: string;
  request_id?: string;
  queries: QueryTrace[];
}

const TRACE_DIR = process.env.AGENT_TRACE_DIR ?? ".agents/traces";
const TRACE_FILE = process.env.AGENT_TRACE_FILE ?? "agent-runs.jsonl";
const QUERY_FILE = process.env.AGENT_QUERY_TRACE_FILE ?? "queries.jsonl";

const storage = new AsyncLocalStorage<TraceContext>();

export function createTraceId(requestId: string): string {
  const random =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  return `trace_${requestId}_${random}`;
}

export function currentTraceContext(): TraceContext | null {
  return storage.getStore() ?? null;
}

export function runWithTraceContext<T>(
  context: { trace_id: string; request_id?: string },
  fn: () => Promise<T>,
): Promise<T> {
  return storage.run({ ...context, queries: [] }, fn);
}

function tracePath(file = TRACE_FILE): string {
  return join(process.cwd(), TRACE_DIR, file);
}

async function appendJsonl(path: string, value: unknown): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  await appendFile(path, `${JSON.stringify(value)}\n`, "utf8");
}

export async function recordQueryTrace(trace: Omit<QueryTrace, "trace_id" | "request_id">): Promise<void> {
  const context = currentTraceContext();
  const entry: QueryTrace = {
    trace_id: context?.trace_id ?? "untraced",
    request_id: context?.request_id,
    ...trace,
  };
  context?.queries.push(entry);
  console.info("[agent.query]", JSON.stringify(entry));
  await appendJsonl(tracePath(QUERY_FILE), entry).catch(() => undefined);
}

export function collectedQueryTraces(): QueryTrace[] {
  return [...(currentTraceContext()?.queries ?? [])];
}

export async function recordAgentRunTrace(trace: AgentRunTrace): Promise<void> {
  console.info("[agent.run]", JSON.stringify(trace));
  await appendJsonl(tracePath(), trace).catch((error) => {
    console.warn("[agent.run.trace_failed]", (error as Error).message);
  });
}

export async function readAgentRunTraces(limit = 500): Promise<AgentRunTrace[]> {
  let text = "";
  try {
    text = await readFile(tracePath(), "utf8");
  } catch {
    return [];
  }
  return text
    .trim()
    .split(/\r?\n/)
    .filter(Boolean)
    .slice(-limit)
    .map((line) => {
      try {
        return JSON.parse(line) as AgentRunTrace;
      } catch {
        return null;
      }
    })
    .filter((trace): trace is AgentRunTrace => Boolean(trace));
}

export function generatedSqlFrom(value: unknown): string[] {
  if (!value || typeof value !== "object") return [];
  const out: string[] = [];
  const stack = [value as Record<string, unknown>];
  while (stack.length) {
    const item = stack.pop();
    if (!item) continue;
    for (const [key, child] of Object.entries(item)) {
      if (/sql/i.test(key) && typeof child === "string") out.push(child);
      else if (child && typeof child === "object" && !Array.isArray(child)) {
        stack.push(child as Record<string, unknown>);
      } else if (Array.isArray(child)) {
        for (const nested of child) {
          if (nested && typeof nested === "object" && !Array.isArray(nested)) {
            stack.push(nested as Record<string, unknown>);
          }
        }
      }
    }
  }
  return out;
}

export function jsonish(value: unknown): JsonValue {
  try {
    return JSON.parse(JSON.stringify(value ?? null)) as JsonValue;
  } catch {
    return String(value);
  }
}
