import {
  AGENT_CONTRACT_VERSION,
  SkillRouteSchema,
  type AgentContext,
  type JsonValue,
  type SkillRoute,
  type UserRequest,
} from "./contracts.ts";

function asRecord(value: JsonValue | undefined): Record<string, JsonValue> {
  return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}

function stringFrom(value: JsonValue | undefined): string | undefined {
  return typeof value === "string" && value.trim() ? value : undefined;
}

function intentFor(request: UserRequest): string {
  if (request.intent) return request.intent.toLowerCase();
  const text = request.message.toLowerCase();
  if (/\b(deepen|investigate|why|root cause|explain)\b/.test(text)) return "deepen";
  if (/\b(surface|overview|open|status|stand|moving|review)\b/.test(text)) return "surface";
  return "unknown";
}

export function routeAgentIntent(request: UserRequest, context: AgentContext): SkillRoute {
  const constraints = asRecord(request.constraints);
  const requestedSkill = stringFrom(constraints.route_skill)?.toLowerCase();
  const intent = request.intent?.toLowerCase() ?? requestedSkill ?? intentFor(request);

  if (intent === "surface" || intent === "open_surface" || intent === "workflow_surface") {
    const missing = context.workflow ? [] : ["workflow"];
    return SkillRouteSchema.parse({
      contract_version: AGENT_CONTRACT_VERSION,
      skill: "workflow_surface",
      supported: missing.length === 0,
      confidence: requestedSkill ? 1 : 0.82,
      reason: "Request asks for a workflow operating surface.",
      required_context: ["workflow"],
      missing_context: missing,
    });
  }

  if (intent === "deepen" || intent === "root_cause" || intent === "investigate") {
    const missing = [
      context.context_graph_id ? null : "context_graph_id",
      context.facts ? null : "facts",
      stringFrom(constraints.slot) ? null : "slot",
    ].filter((value): value is string => Boolean(value));

    return SkillRouteSchema.parse({
      contract_version: AGENT_CONTRACT_VERSION,
      skill: "deepen",
      supported: missing.length === 0,
      confidence: requestedSkill ? 1 : 0.78,
      reason: "Request asks to investigate one existing surface slot.",
      required_context: ["context_graph_id", "facts", "slot"],
      missing_context: missing,
    });
  }

  if (intent === "run_insight" || intent === "insight_query") {
    const missing = [
      stringFrom(constraints.insight_type) ? null : "insight_type",
      stringFrom(constraints.from_time) ? null : "from_time",
      stringFrom(constraints.to_time) ? null : "to_time",
    ].filter((value): value is string => Boolean(value));
    return SkillRouteSchema.parse({
      contract_version: AGENT_CONTRACT_VERSION,
      skill: "run_insight",
      supported: missing.length === 0,
      confidence: requestedSkill ? 1 : 0.9,
      reason: "Request asks for a direct metric insight query.",
      required_context: ["insight_type", "from_time", "to_time"],
      missing_context: missing,
    });
  }

  if (intent === "query_atom" || intent === "atom_query" || intent === "materialize_atom") {
    const missing = [
      stringFrom(constraints.atomId) || stringFrom(constraints.atom_id) || stringFrom(constraints.insightType) || stringFrom(constraints.insight_type)
        ? null
        : "atom_id_or_insight_type",
      stringFrom(constraints.fromtime) ? null : "fromtime",
      stringFrom(constraints.totime) ? null : "totime",
    ].filter((value): value is string => Boolean(value));
    return SkillRouteSchema.parse({
      contract_version: AGENT_CONTRACT_VERSION,
      skill: intent === "materialize_atom" ? "materialize_atom" : "query_atom",
      supported: missing.length === 0,
      confidence: requestedSkill ? 1 : 0.9,
      reason: "Request asks for a direct atomic insight execution.",
      required_context: ["atom_id_or_insight_type", "fromtime", "totime"],
      missing_context: missing,
    });
  }

  if (intent === "run_skill" || intent === "skill_run") {
    const missing = [
      stringFrom(constraints.skill_name) || stringFrom(constraints.skill) ? null : "skill",
      stringFrom(constraints.contextGraphId) || stringFrom(constraints.context_graph_id)
        ? null
        : "context_graph_id",
    ].filter((value): value is string => Boolean(value));
    return SkillRouteSchema.parse({
      contract_version: AGENT_CONTRACT_VERSION,
      skill: "run_skill",
      supported: missing.length === 0,
      confidence: requestedSkill ? 1 : 0.9,
      reason: "Request asks for a direct declared skill run.",
      required_context: ["skill", "context_graph_id"],
      missing_context: missing,
    });
  }

  return SkillRouteSchema.parse({
    contract_version: AGENT_CONTRACT_VERSION,
    skill: null,
    supported: false,
    confidence: 0,
    reason: "No supported single-skill route matched the request.",
    required_context: [],
    missing_context: [],
  });
}
