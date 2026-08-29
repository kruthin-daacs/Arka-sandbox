import { z } from "zod";

export const AGENT_CONTRACT_VERSION = "agent-contracts/v1" as const;

export const AgentErrorCodeSchema = z.enum([
  "MISSING_CONTEXT",
  "INVALID_METRIC",
  "QUERY_FAILED",
  "PERMISSION_DENIED",
  "LOW_CONFIDENCE",
  "UNSUPPORTED_INTENT",
  "INVALID_JUDGMENT",
]);

export type AgentErrorCode = z.infer<typeof AgentErrorCodeSchema>;

const JsonSchema: z.ZodType<JsonValue> = z.lazy(() =>
  z.union([
    z.string(),
    z.number(),
    z.boolean(),
    z.null(),
    z.array(JsonSchema),
    z.record(z.string(), JsonSchema),
  ]),
);

export type JsonValue =
  | string
  | number
  | boolean
  | null
  | JsonValue[]
  | { [key: string]: JsonValue };

export const ContractMetadataSchema = z
  .object({
    contract_version: z.literal(AGENT_CONTRACT_VERSION),
    request_id: z.string().optional(),
    trace_id: z.string().optional(),
    source: z.string().optional(),
    duration_ms: z.number().nonnegative().optional(),
    created_at: z.string().datetime().optional(),
  })
  .catchall(JsonSchema);

export const AgentErrorSchema = z.object({
  code: AgentErrorCodeSchema,
  message: z.string().min(1),
  hint: z.string().optional(),
  details: JsonSchema.optional(),
});

export const UserRequestSchema = z.object({
  contract_version: z.literal(AGENT_CONTRACT_VERSION),
  request_id: z.string().min(1),
  message: z.string().min(1),
  user_id: z.string().optional(),
  intent: z.string().optional(),
  timezone: z.string().optional(),
  locale: z.string().optional(),
  attachments: z
    .array(
      z.object({
        id: z.string().min(1),
        kind: z.string().min(1),
        name: z.string().optional(),
        metadata: z.record(z.string(), JsonSchema).optional(),
      }),
    )
    .default([]),
  constraints: z.record(z.string(), JsonSchema).default({}),
  metadata: ContractMetadataSchema.optional(),
});

export const AgentContextSchema = z.object({
  contract_version: z.literal(AGENT_CONTRACT_VERSION),
  request_id: z.string().min(1),
  workspace_id: z.string().optional(),
  context_graph_id: z.string().optional(),
  workflow: z.string().optional(),
  period: z
    .object({
      fromtime: z.string(),
      totime: z.string(),
      grain: z.string(),
    })
    .optional(),
  permissions: z.array(z.string()).default([]),
  facts: z.record(z.string(), JsonSchema).optional(),
  memory: z.record(z.string(), JsonSchema).default({}),
  metadata: ContractMetadataSchema.optional(),
});

export const SkillRouteSchema = z.object({
  contract_version: z.literal(AGENT_CONTRACT_VERSION),
  skill: z.string().min(1).nullable(),
  supported: z.boolean(),
  confidence: z.number().min(0).max(1),
  reason: z.string().min(1),
  required_context: z.array(z.string()).default([]),
  missing_context: z.array(z.string()).default([]),
  metadata: ContractMetadataSchema.optional(),
});

export const ToolCallSchema = z.object({
  contract_version: z.literal(AGENT_CONTRACT_VERSION),
  id: z.string().min(1),
  tool_name: z.string().min(1),
  input: JsonSchema,
  metadata: ContractMetadataSchema.optional(),
});

export const ToolResultSchema = z.discriminatedUnion("success", [
  z.object({
    contract_version: z.literal(AGENT_CONTRACT_VERSION),
    success: z.literal(true),
    data: JsonSchema,
    error: z.null().default(null),
    metadata: ContractMetadataSchema,
  }),
  z.object({
    contract_version: z.literal(AGENT_CONTRACT_VERSION),
    success: z.literal(false),
    data: z.null().default(null),
    error: AgentErrorSchema,
    metadata: ContractMetadataSchema,
  }),
]);

export const AgentPlanSchema = z.object({
  contract_version: z.literal(AGENT_CONTRACT_VERSION),
  request_id: z.string().min(1),
  objective: z.string().min(1),
  route: SkillRouteSchema.optional(),
  steps: z
    .array(
      z.object({
        id: z.string().min(1),
        description: z.string().min(1),
        status: z.enum(["pending", "in_progress", "completed", "blocked"]),
        tool_calls: z.array(ToolCallSchema).default([]),
      }),
    )
    .default([]),
  metadata: ContractMetadataSchema.optional(),
});

export const ValidationIssueSchema = z.object({
  code: AgentErrorCodeSchema,

  detail_code: z.string().min(1).optional(),

  slot: z.string().min(1).optional(),
  message: z.string().min(1),
  path: z.array(z.union([z.string(), z.number()])).default([]),
  details: JsonSchema.optional(),
});

export const ValidationResultSchema = z.object({
  contract_version: z.literal(AGENT_CONTRACT_VERSION),
  valid: z.boolean(),
  errors: z.array(ValidationIssueSchema).default([]),
  warnings: z.array(ValidationIssueSchema).default([]),
  metadata: ContractMetadataSchema.optional(),
});

export const AgentResponseSchema = z.object({
  contract_version: z.literal(AGENT_CONTRACT_VERSION),
  request_id: z.string().min(1),
  success: z.boolean(),
  message: z.string().min(1),
  data: JsonSchema.optional(),
  plan: AgentPlanSchema.optional(),
  tool_results: z.array(ToolResultSchema).default([]),
  validation: ValidationResultSchema.optional(),
  error: AgentErrorSchema.nullable().default(null),
  metadata: ContractMetadataSchema.optional(),
});

export type UserRequest = z.infer<typeof UserRequestSchema>;
export type AgentContext = z.infer<typeof AgentContextSchema>;
export type SkillRoute = z.infer<typeof SkillRouteSchema>;
export type AgentPlan = z.infer<typeof AgentPlanSchema>;
export type ToolCall = z.infer<typeof ToolCallSchema>;
export type ToolResult = z.infer<typeof ToolResultSchema>;
export type ValidationIssue = z.infer<typeof ValidationIssueSchema>;
export type ValidationResult = z.infer<typeof ValidationResultSchema>;
export type AgentResponse = z.infer<typeof AgentResponseSchema>;

export function contractMetadata(
  metadata: Omit<z.input<typeof ContractMetadataSchema>, "contract_version"> = {},
): z.infer<typeof ContractMetadataSchema> {
  return ContractMetadataSchema.parse({
    contract_version: AGENT_CONTRACT_VERSION,
    ...metadata,
  });
}

export function toolSuccess(
  data: JsonValue,
  metadata: Omit<z.input<typeof ContractMetadataSchema>, "contract_version"> = {},
): ToolResult {
  return ToolResultSchema.parse({
    contract_version: AGENT_CONTRACT_VERSION,
    success: true,
    data,
    error: null,
    metadata: contractMetadata(metadata),
  });
}

export function toolFailure(
  code: AgentErrorCode,
  message: string,
  metadata: Omit<z.input<typeof ContractMetadataSchema>, "contract_version"> = {},
  options: { hint?: string; details?: JsonValue } = {},
): ToolResult {
  return ToolResultSchema.parse({
    contract_version: AGENT_CONTRACT_VERSION,
    success: false,
    data: null,
    error: { code, message, ...options },
    metadata: contractMetadata(metadata),
  });
}

export function normalizeToolResult(
  value: unknown,
  metadata: Omit<z.input<typeof ContractMetadataSchema>, "contract_version"> = {},
): ToolResult {
  const parsed = ToolResultSchema.safeParse(value);
  if (parsed.success) return parsed.data;

  if (value && typeof value === "object" && "error" in value) {
    const failure = value as { error?: unknown; hint?: unknown };
    return toolFailure("QUERY_FAILED", String(failure.error ?? "tool failed"), metadata, {
      hint: typeof failure.hint === "string" ? failure.hint : undefined,
      details: value as JsonValue,
    });
  }

  return toolSuccess((value ?? null) as JsonValue, metadata);
}
