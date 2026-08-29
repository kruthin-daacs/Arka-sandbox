// The single tool registry.
//
// Until this file existed, four tools had two implementations: an eve
// `defineTool` in agent/tools/ that the conversational assistant used, and a
// hand-rolled branch in orchestrator.ts that the judged surface used. Both
// wrapped the same lib/context/client.ts calls, and they had already drifted —
// the eve query_atom returns a `dimension_note` explaining which slice it chose
// and a hint pointing at list_atoms; the orchestrator's copy returned neither.
//
// The eve definitions are now the only implementations. The orchestrator calls
// them through here, so a fix to a tool lands for the assistant and the surface
// at once, and there is one description for the model to read.

import materializeAtomTool from "../../agent/tools/materialize_atom.ts";
import queryAtomTool from "../../agent/tools/query_atom.ts";
import runInsightTool from "../../agent/tools/run_insight.ts";
import runSkillTool from "../../agent/tools/run_skill.ts";
import { fail } from "./tool_result.ts";
import type { ToolResult } from "./contracts.ts";

type EveTool = {
  description: string;
  inputSchema: { safeParse?: (input: unknown) => { success: boolean; data?: unknown; error?: unknown } };
  execute: (input: never, ctx: never) => Promise<ToolResult> | ToolResult;
};

// The runtime tool name for an eve static tool is its filename slug. The
// planner has always emitted camelCase, so both spellings resolve to the same
// definition rather than making one of them wrong.
const TOOLS: Record<string, EveTool> = {
  run_insight: runInsightTool as unknown as EveTool,
  runInsight: runInsightTool as unknown as EveTool,
  query_atom: queryAtomTool as unknown as EveTool,
  queryAtom: queryAtomTool as unknown as EveTool,
  materialize_atom: materializeAtomTool as unknown as EveTool,
  materializeAtom: materializeAtomTool as unknown as EveTool,
  run_skill: runSkillTool as unknown as EveTool,
  runSkill: runSkillTool as unknown as EveTool,
};

export function isEveTool(name: string): boolean {
  return name in TOOLS;
}

/** The canonical (filename-slug) names, for contract checks and logging. */
export function eveToolNames(): string[] {
  return Object.keys(TOOLS).filter((name) => name.includes("_"));
}

// The planner's older camelCase argument names, kept working so a rewrite of the
// planner is not a prerequisite for this consolidation.
const ALIASES: Record<string, string> = {
  insightType: "insight_type",
  atomId: "atom_id",
  contextGraphId: "context_graph_id",
  metricName: "metric_name",
  skillName: "skill",
  skill_name: "skill",
  fromTime: "fromtime",
  toTime: "totime",
  from_time: "fromtime",
  to_time: "totime",
  expectedRates: "expected_rates",
  funnelName: "funnel_name",
};

function normalise(input: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input)) {
    if (value === undefined || value === null) continue;
    const target = ALIASES[key] ?? key;
    // An explicit canonical key always wins over an alias for the same field.
    if (target in out && key !== target) continue;
    out[target] = value;
  }
  return out;
}

// runInsight is the one tool whose window arrives as from_time/to_time — its own
// schema keeps those names, so undo the alias for it alone.
const WINDOW_AS_TIME = new Set(["run_insight", "runInsight"]);

/**
 * Runs an eve tool definition directly. `ctx` is unused by every tool in
 * agent/tools — they read the intelligence backend, not the session — so an
 * empty context is passed rather than fabricating a session.
 */
export async function invokeEveTool(
  name: string,
  rawInput: Record<string, unknown>,
): Promise<ToolResult> {
  const tool = TOOLS[name];
  if (!tool) {
    return fail("UNSUPPORTED_INTENT", `no eve tool named "${name}"`, { source: "eve-tools" });
  }

  let input = normalise(rawInput);
  if (WINDOW_AS_TIME.has(name)) {
    const { fromtime, totime, ...rest } = input;
    input = {
      ...rest,
      ...(fromtime ? { from_time: fromtime } : {}),
      ...(totime ? { to_time: totime } : {}),
    };
  }

  // Validate against the tool's own schema so a bad call fails with the same
  // message the model would get through eve, not a downstream type error.
  const parsed = tool.inputSchema?.safeParse?.(input);
  if (parsed && !parsed.success) {
    const issues = (parsed.error as { issues?: { path?: unknown[]; message?: string }[] })?.issues ?? [];
    const detail = issues
      .map((i) => `${(i.path ?? []).join(".") || "(root)"}: ${i.message ?? "invalid"}`)
      .join("; ");
    return fail("MISSING_CONTEXT", `${name} was called with invalid input — ${detail}`, {
      details: { input },
      source: "eve-tools",
    });
  }

  try {
    return await tool.execute((parsed?.data ?? input) as never, {} as never);
  } catch (error) {
    return fail("QUERY_FAILED", `${name} threw — ${(error as Error).message}`, {
      source: "eve-tools",
    });
  }
}
