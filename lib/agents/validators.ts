import {
  AGENT_CONTRACT_VERSION,
  UserRequestSchema,
  AgentContextSchema,
  ValidationResultSchema,
  type AgentContext,
  type AgentErrorCode,
  type AgentPlan,
  type JsonValue,
  type ToolResult,
  type UserRequest,
  type ValidationIssue,
  type ValidationResult,
} from "./contracts.ts";
import type { AgentRuntimeLimits } from "./state.ts";
import type { Verdict } from "../lab/validate.ts";

function issue(code: AgentErrorCode, message: string, path: Array<string | number> = []) {
  return { code, message, path };
}

function cleanPath(path: PropertyKey[]): Array<string | number> {
  return path.filter((part): part is string | number => typeof part === "string" || typeof part === "number");
}

export function parseAgentInput(
  request: unknown,
  context: unknown,
): { request: UserRequest; context: AgentContext } | { validation: ValidationResult } {
  const parsedRequest = UserRequestSchema.safeParse(request);
  const parsedContext = AgentContextSchema.safeParse(context);
  const errors = [
    ...(parsedRequest.success
      ? []
      : parsedRequest.error.issues.map((err) =>
          issue("MISSING_CONTEXT", err.message, ["request", ...cleanPath(err.path)]),
        )),
    ...(parsedContext.success
      ? []
      : parsedContext.error.issues.map((err) =>
          issue("MISSING_CONTEXT", err.message, ["context", ...cleanPath(err.path)]),
        )),
  ];

  if (errors.length) {
    return {
      validation: ValidationResultSchema.parse({
        contract_version: AGENT_CONTRACT_VERSION,
        valid: false,
        errors,
        warnings: [],
      }),
    };
  }

  if (!parsedRequest.success || !parsedContext.success) {
    return {
      validation: ValidationResultSchema.parse({
        contract_version: AGENT_CONTRACT_VERSION,
        valid: false,
        errors: [issue("MISSING_CONTEXT", "Request or context could not be parsed.")],
        warnings: [],
      }),
    };
  }

  return { request: parsedRequest.data, context: parsedContext.data };
}

export function validatePlan(plan: AgentPlan, limits: AgentRuntimeLimits): ValidationResult {
  const errors = [];
  const warnings = [];

  if (!plan.route?.supported) {
    errors.push(
      issue(
        plan.route?.missing_context.length ? "MISSING_CONTEXT" : "UNSUPPORTED_INTENT",
        plan.route?.missing_context.length
          ? `Missing context: ${plan.route.missing_context.join(", ")}`
          : plan.route?.reason ?? "Unsupported intent",
        ["route"],
      ),
    );
  }

  if (plan.steps.length > limits.maxSteps) {
    errors.push(
      issue(
        "UNSUPPORTED_INTENT",
        `Plan has ${plan.steps.length} steps, above maxSteps=${limits.maxSteps}`,
        ["steps"],
      ),
    );
  }

  if ((plan.route?.confidence ?? 0) > 0 && (plan.route?.confidence ?? 0) < 0.5) {
    warnings.push(issue("LOW_CONFIDENCE", "Route confidence is low.", ["route", "confidence"]));
  }

  return ValidationResultSchema.parse({
    contract_version: AGENT_CONTRACT_VERSION,
    valid: errors.length === 0,
    errors,
    warnings,
  });
}


/**
 * The judgment validator in lib/lab/validate.ts speaks a fine-grained vocabulary
 * (number_invented, tone_exceeds, basis_unresolved, ...) that the coarse
 * AgentErrorCode enum cannot express. Carry both: the coarse code keeps the
 * contract stable for clients, detail_code and slot preserve what the validator
 * actually found so traces and dashboards can see it.
 */
export function judgmentValidation(verdict: Verdict): ValidationResult {
  const asIssue = (finding: Verdict["errors"][number]): ValidationIssue => ({
    code: "INVALID_JUDGMENT",
    detail_code: finding.code,
    slot: finding.slot,
    message: finding.message,
    path: ["judgment", finding.slot],
  });

  return ValidationResultSchema.parse({
    contract_version: AGENT_CONTRACT_VERSION,
    valid: verdict.ok,
    errors: verdict.errors.map(asIssue),
    warnings: verdict.warnings.map(asIssue),
  });
}


/**
 * Fold several ValidationResults into one. Used to keep plan validation and
 * judgment validation in a single field rather than letting one shadow the other.
 */
export function mergeValidation(
  ...results: Array<ValidationResult | null | undefined>
): ValidationResult {
  const present = results.filter((result): result is ValidationResult => Boolean(result));

  return ValidationResultSchema.parse({
    contract_version: AGENT_CONTRACT_VERSION,
    valid: present.every((result) => result.valid),
    errors: present.flatMap((result) => result.errors),
    warnings: present.flatMap((result) => result.warnings),
  });
}


/**
 * openSurface/tapFlag return a full SurfaceResult when the worker ran, even if the
 * validator rejected the judgment: verdict.ok is false, renderable is false, and
 * there is no `error` key. That is a successful *run* with an unusable *judgment*,
 * so the tool result stays a success (the route still plates FACTS-only atoms) and
 * the rejection has to be surfaced here instead, or nothing downstream can see it.
 */
export function verdictFrom(result: ToolResult): Verdict | null {
  if (!result.success) return null;
  const data = result.data;
  if (!data || typeof data !== "object" || Array.isArray(data)) return null;

  const verdict = (data as Record<string, JsonValue>).verdict;
  if (!verdict || typeof verdict !== "object" || Array.isArray(verdict)) return null;

  const candidate = verdict as Record<string, JsonValue>;
  if (typeof candidate.ok !== "boolean") return null;
  if (!Array.isArray(candidate.errors) || !Array.isArray(candidate.warnings)) return null;

  return candidate as unknown as Verdict;
}
