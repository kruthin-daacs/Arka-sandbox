import {
  AGENT_CONTRACT_VERSION,
  AgentPlanSchema,
  type AgentContext,
  type AgentPlan,
  type JsonValue,
  type SkillRoute,
  type ToolCall,
  type UserRequest,
} from "./contracts.ts";

function asRecord(value: JsonValue | undefined): Record<string, JsonValue> {
  return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}

function optionalArray(value: JsonValue | undefined): string[] | undefined {
  return Array.isArray(value) && value.every((item) => typeof item === "string")
    ? value
    : undefined;
}

function toolCall(id: string, toolName: string, input: JsonValue): ToolCall {
  return {
    contract_version: AGENT_CONTRACT_VERSION,
    id,
    tool_name: toolName,
    input,
  };
}

function deepenInput(request: UserRequest, context: AgentContext): JsonValue {
  const constraints = asRecord(request.constraints);
  return {
    workflow: context.workflow ?? "revenue",
    ...(context.context_graph_id ? { contextGraphId: context.context_graph_id } : {}),
    ...(typeof constraints.slot === "string" ? { slot: constraints.slot } : {}),
    question: request.message,
    facts: context.facts ?? null,
    focus: constraints.focus ?? null,
  };
}

function copyConstraints(request: UserRequest): JsonValue {
  return asRecord(request.constraints);
}

export function buildAgentPlan({
  request,
  context,
  route,
}: {
  request: UserRequest;
  context: AgentContext;
  route: SkillRoute;
}): AgentPlan {
  if (!route.supported || !route.skill) {
    return AgentPlanSchema.parse({
      contract_version: AGENT_CONTRACT_VERSION,
      request_id: request.request_id,
      objective: request.message,
      route,
      steps: [],
    });
  }

  const constraints = asRecord(request.constraints);
  const calls =
    route.skill === "workflow_surface"
      ? [
          toolCall("open-surface", "openSurface", {
            workflow: context.workflow ?? "revenue",
            order: optionalArray(constraints.order) ?? null,
          }),
        ]
      : route.skill === "deepen"
        ? [
            toolCall("deepen-slot", "tapFlag", deepenInput(request, context)),
          ]
        : route.skill === "run_insight"
          ? [toolCall("run-insight", "runInsight", copyConstraints(request))]
          : route.skill === "query_atom"
            ? [toolCall("query-atom", "queryAtom", copyConstraints(request))]
            : route.skill === "materialize_atom"
              ? [toolCall("materialize-atom", "materializeAtom", copyConstraints(request))]
              : route.skill === "run_skill"
                ? [toolCall("run-skill", "runSkill", copyConstraints(request))]
                : [];

  return AgentPlanSchema.parse({
    contract_version: AGENT_CONTRACT_VERSION,
    request_id: request.request_id,
    objective: request.message,
    route,
    steps: [
      {
        id: route.skill,
        description: `Run ${route.skill} as a single explicit skill step.`,
        status: "pending",
        tool_calls: calls,
      },
    ],
  });
}
