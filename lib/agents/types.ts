
import type { Facts, Judgment, Verdict } from "../lab/validate.ts";
import type { Recipe } from "../lab/validate.ts";
import type { PlatingPlan } from "./render.ts";

export type { Facts, Judgment, Recipe, Verdict };
export type {
  AgentContext,
  AgentErrorCode,
  AgentPlan,
  AgentResponse,
  SkillRoute,
  ToolCall,
  ToolResult,
  UserRequest,
  ValidationResult,
} from "./contracts.ts";


export interface RecipePair {
  id: string;
  spec: Recipe & Record<string, unknown>;
  skill: string;
  meta: Record<string, unknown>;
}


export interface WorkerResult {
  judgment: Judgment | null;
  verdict: Verdict;
  renderable: boolean;
  attempts: number;
  error?: string;
  raw?: string;
}


export interface SpawnScope {
  workflow: string;
  contextGraphId: string;
  slot: string;
  question: string;
  focus?: { dimension: string; member: string } | null;
  period: { fromtime: string; totime: string; grain: string };
}


export interface Probe {

  name: string;
  intent: string;
  insightType: string;
  metric?: string;
  dimension?: string;
  rows: unknown[] | null;
  error?: string;
}


export interface SubAgentResult extends WorkerResult {
  scope: SpawnScope;
  probes: Probe[];
  facts: Facts;
  plating: PlatingPlan;
}
