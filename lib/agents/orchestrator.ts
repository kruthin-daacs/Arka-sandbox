import { isWorkflow } from "../derive.ts";
import type { Facts, Verdict } from "./types.ts";
import {
  AGENT_CONTRACT_VERSION,
  toolFailure,
  toolSuccess,
  type AgentContext,
  type AgentResponse,
  type JsonValue,
  type ToolCall,
  type ToolResult,
  type UserRequest,
  type ValidationResult,
} from "./contracts.ts";
import {
  collectedQueryTraces,
  generatedSqlFrom,
  jsonish,
  recordAgentRunTrace,
  runWithTraceContext,
  type TokenUsage,
} from "./observability.ts";
import { buildAgentPlan } from "./planner.ts";
import { composeAgentResponse } from "./response_composer.ts";
import { routeAgentIntent } from "./router.ts";
import { createAgentState, recordAttempt, remainingMs, type AgentRuntimeLimits } from "./state.ts";
import { invokeEveTool, isEveTool } from "./eve-tools.ts";
import {
  judgmentValidation,
  mergeValidation,
  parseAgentInput,
  validatePlan,
  verdictFrom,
} from "./validators.ts";
import { openSurface, tapFlag } from "./workflow-agent.ts";

export interface RunAgentOptions {
  limits?: Partial<AgentRuntimeLimits>;
}

function intentLabel(request: UserRequest): string | null {
  if (request.intent) return request.intent;
  const text = request.message.toLowerCase();
  if (/\b(deepen|investigate|why|root cause|explain)\b/.test(text)) return "deepen";
  if (/\b(surface|overview|open|status|stand|moving|review)\b/.test(text)) return "surface";
  return null;
}

function asRecord(value: JsonValue): Record<string, JsonValue> {
  return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}

function asFocus(value: JsonValue | undefined): { dimension: string; member: string } | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return typeof value.dimension === "string" && typeof value.member === "string"
    ? { dimension: value.dimension, member: value.member }
    : null;
}

function timeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  if (ms <= 0) return Promise.reject(new Error("agent run timed out before execution started"));
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`agent run timed out after ${ms}ms`)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

async function executeToolCall(call: ToolCall, context: AgentContext): Promise<ToolResult> {
  const input = asRecord(call.input);

  if (call.tool_name === "openSurface") {
    const workflow = typeof input.workflow === "string" ? input.workflow : context.workflow;
    if (!isWorkflow(workflow)) {
      return toolFailure("UNSUPPORTED_INTENT", `"${workflow ?? "unknown"}" is not a runnable workflow`);
    }
    const order =
      Array.isArray(input.order) && input.order.every((item) => typeof item === "string")
        ? input.order
        : undefined;
    const result = await openSurface(workflow, order);
    if ("error" in result && !("verdict" in result)) {
      return toolFailure("QUERY_FAILED", result.error, {}, { details: jsonish(result) });
    }
    return toolSuccess(jsonish(result));
  }

  if (call.tool_name === "tapFlag") {
    const workflow = typeof input.workflow === "string" ? input.workflow : context.workflow;
    if (!isWorkflow(workflow)) {
      return toolFailure("UNSUPPORTED_INTENT", `"${workflow ?? "unknown"}" is not a runnable workflow`);
    }
    if (typeof input.contextGraphId !== "string") {
      return toolFailure("MISSING_CONTEXT", "contextGraphId is required");
    }
    if (typeof input.slot !== "string") {
      return toolFailure("MISSING_CONTEXT", "slot is required");
    }
    if (!input.facts || typeof input.facts !== "object" || Array.isArray(input.facts)) {
      return toolFailure("MISSING_CONTEXT", "facts is required");
    }

    const result = await tapFlag({
      workflow,
      contextGraphId: input.contextGraphId,
      slot: input.slot,
      question: typeof input.question === "string" ? input.question : "",
      facts: input.facts as Facts,
      focus: asFocus(input.focus),
    });
    if ("error" in result && !("verdict" in result)) {
      return toolFailure("QUERY_FAILED", result.error, {}, { details: jsonish(result) });
    }
    return toolSuccess(jsonish(result));
  }

  // Everything that reads the intelligence backend goes through the eve tool
  // definitions in agent/tools/ — one implementation, shared with the
  // conversational assistant. openSurface and tapFlag above stay here: they
  // drive this app's own recipe/validator loop rather than the backend.
  if (isEveTool(call.tool_name)) {
    return invokeEveTool(call.tool_name, input);
  }

  return toolFailure("UNSUPPORTED_INTENT", `unsupported tool call "${call.tool_name}"`);
}

async function executeWithRetries({
  call,
  context,
  state,
}: {
  call: ToolCall;
  context: AgentContext;
  state: ReturnType<typeof createAgentState>;
}): Promise<ToolResult> {
  let last: ToolResult = toolFailure("QUERY_FAILED", "tool did not run", state.metadata);

  while ((state.attempts[call.id] ?? 0) <= state.limits.maxRetries) {
    recordAttempt(state, call.id);
    try {
      const result = await timeout(executeToolCall(call, context), remainingMs(state));
      last = {
        ...result,
        metadata: {
          ...result.metadata,
          request_id: state.request.request_id,
          ...(state.metadata.trace_id ? { trace_id: state.metadata.trace_id } : {}),
          source: call.tool_name,
        },
      };
    } catch (error) {
      last = toolFailure("QUERY_FAILED", (error as Error).message, {
        request_id: state.request.request_id,
        trace_id: state.metadata.trace_id,
        source: call.tool_name,
      });
    }

    if (last.success) return last;
  }

  return last;
}

export async function runAgent(
  requestInput: UserRequest | unknown,
  contextInput: AgentContext | unknown,
  options: RunAgentOptions = {},
): Promise<AgentResponse> {
  const parsed = parseAgentInput(requestInput, contextInput);
  if ("validation" in parsed) {
    const requestId =
      requestInput && typeof requestInput === "object" && "request_id" in requestInput
        ? String(requestInput.request_id)
        : "unknown";
    const response = composeAgentResponse({
      requestId,
      success: false,
      message: "Agent input failed contract validation.",
      validation: parsed.validation,
      error: { code: "MISSING_CONTEXT", message: "Request or context does not match agent contracts." },
      traceId: "untraced",
    });
    await recordAgentRunTrace({
      schema_version: "agent-observability/v1",
      trace_id: response.metadata?.trace_id ?? "untraced",
      request_id: requestId,
      user_prompt:
        requestInput && typeof requestInput === "object" && "message" in requestInput
          ? String(requestInput.message)
          : "",
      detected_intent: null,
      selected_skill: null,
      agent_plan: null,
      tool_calls: [],
      generated_sql: [],
      validation_result: parsed.validation,
      final_response: response,
      latency: response.metadata?.duration_ms ?? 0,
      token_usage: null,
      error_code: "MISSING_CONTEXT",
      confidence: null,
      cost_per_request: null,
      clarification_requested: false,
      created_at: new Date().toISOString(),
    });
    return response;
  }

  const state = createAgentState({
    request: parsed.request,
    context: parsed.context,
    limits: options.limits,
  });

  return runWithTraceContext({
    trace_id: state.metadata.trace_id ?? parsed.request.request_id,
    request_id: parsed.request.request_id,
  }, async () => {
    const route = routeAgentIntent(parsed.request, parsed.context);
    const plan = buildAgentPlan({ request: parsed.request, context: parsed.context, route });
    const validation = validatePlan(plan, state.limits);

    let response: AgentResponse;
    const toolResults: ToolResult[] = [];
    let effectiveValidation: ValidationResult = validation;

    if (!validation.valid) {
      const first = validation.errors[0];
      response = composeAgentResponse({
        requestId: parsed.request.request_id,
        success: false,
        message: first.message,
        plan,
        validation: effectiveValidation,
        error: { code: first.code, message: first.message },
        durationMs: Date.now() - state.startedAt,
        traceId: state.metadata.trace_id,
      });
    } else {
      const calls = plan.steps.flatMap((step) => step.tool_calls);

      for (const call of calls) {
        if (toolResults.length >= state.limits.maxSteps) {
          toolResults.push(
            toolFailure("UNSUPPORTED_INTENT", `Stopped at maxSteps=${state.limits.maxSteps}`, {
              request_id: parsed.request.request_id,
              trace_id: state.metadata.trace_id,
              source: "agent.orchestrator",
            }),
          );
          break;
        }
        toolResults.push(await executeWithRetries({ call, context: parsed.context, state }));
      }

      const failed = toolResults.find((result) => !result.success);
      const verdicts = toolResults.map(verdictFrom).filter((v): v is Verdict => v !== null);
      effectiveValidation = mergeValidation(validation, ...verdicts.map(judgmentValidation));
      const rejected = verdicts.some((verdict) => !verdict.ok);

      response = composeAgentResponse({
        requestId: parsed.request.request_id,
        // A rejected judgment is NOT a failed run: the surface still plates
        // FACTS-only atoms, so keep success true or legacyBody() drops agent.data
        // and the UI loses its figures-only degradation. The rejection travels in
        // `validation` instead.
        success: !failed,
        message: failed
          ? failed.error.message
          : rejected
            ? "Agent run completed; judgment was rejected and withheld."
            : "Agent run completed.",
        data: failed ? undefined : (toolResults.at(-1)?.data ?? null),
        plan,
        toolResults,
        validation: effectiveValidation,
        error: failed ? failed.error : null,
        durationMs: Date.now() - state.startedAt,
        traceId: state.metadata.trace_id,
      });
    }

    const queries = collectedQueryTraces();
    const generatedSql = [
      ...queries.map((query) => query.generated_sql).filter((sql): sql is string => Boolean(sql)),
      ...toolResults.flatMap((result) => generatedSqlFrom(result)),
    ];
    const tokenUsage = response.metadata?.token_usage as TokenUsage | undefined;
    await recordAgentRunTrace({
      schema_version: "agent-observability/v1",
      trace_id: state.metadata.trace_id ?? parsed.request.request_id,
      request_id: parsed.request.request_id,
      user_prompt: parsed.request.message,
      detected_intent: intentLabel(parsed.request),
      selected_skill: plan.route?.skill ?? null,
      agent_plan: plan,
      tool_calls: plan.steps.flatMap((step) => step.tool_calls),
      generated_sql: [...new Set(generatedSql)],
      validation_result: effectiveValidation,
      final_response: response,
      latency: Date.now() - state.startedAt,
      token_usage: tokenUsage ?? null,
      error_code: response.error?.code ?? effectiveValidation.errors[0]?.code ?? null,
      confidence: plan.route?.confidence ?? null,
      cost_per_request:
        typeof response.metadata?.cost_usd === "number" ? response.metadata.cost_usd : null,
      clarification_requested: response.error?.code === "MISSING_CONTEXT",
      created_at: new Date().toISOString(),
    });

    return response;
  });
}

export { AGENT_CONTRACT_VERSION };
