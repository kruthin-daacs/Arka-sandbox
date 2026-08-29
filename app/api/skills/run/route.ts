
import { NextResponse } from "next/server";

import { AGENT_CONTRACT_VERSION, runAgent } from "@/lib/agents/orchestrator";
import type { SkillRun, SkillStepResult } from "@/lib/context/types";

interface RunRequest {
  skill?: string;
  contextGraphId?: string;
  fromtime?: string;
  totime?: string;
  order?: string[];
}

export interface NormalizedStep extends SkillStepResult {
  readingText: string | null;
}


function readingTextOf(step: SkillStepResult): string | null {
  const data = step.data;
  if (!data || typeof data !== "object") return null;

  const tiers = step.reading
    ? [`${step.reading}_interpretation`]
    :
      ["h1_interpretation", "h2_interpretation", "h3_interpretation"];

  for (const key of tiers) {
    const value = (data as Record<string, unknown>)[key];
    if (typeof value === "string" && value.trim().length > 0) return value;
  }
  return null;
}

function normalized(value: string | null | undefined): string {
  return (value ?? "")
    .toLowerCase()
    .replace(/[_—–-]+/g, " ")
    .replace(/[^\w\s]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function inRequestedOrder(steps: NormalizedStep[], order?: string[]): NormalizedStep[] {
  if (!order?.length) return steps;
  const rank = new Map(order.map((question, index) => [normalized(question), index]));
  const ranked = steps.filter((step) => rank.has(normalized(step.question)));
  const rest = steps.filter((step) => !rank.has(normalized(step.question)));
  ranked.sort((a, b) => (rank.get(normalized(a.question)) ?? 0) - (rank.get(normalized(b.question)) ?? 0));
  return [...ranked, ...rest];
}

export async function POST(request: Request) {
  let body: RunRequest;
  try {
    body = (await request.json()) as RunRequest;
  } catch {
    return NextResponse.json({ error: "body must be JSON" }, { status: 400 });
  }

  const { skill, contextGraphId, fromtime, totime, order } = body;
  if (!skill || !contextGraphId) {
    return NextResponse.json(
      { error: "skill and contextGraphId are required" },
      { status: 400 },
    );
  }

  const id = request.headers.get("x-request-id") ?? crypto.randomUUID();
  const traceId = request.headers.get("x-trace-id") ?? undefined;
  const agent = await runAgent(
    {
      contract_version: AGENT_CONTRACT_VERSION,
      request_id: id,
      message: `Run ${skill} skill.`,
      intent: "run_skill",
      constraints: {
        skill,
        contextGraphId,
        ...(fromtime ? { fromtime } : {}),
        ...(totime ? { totime } : {}),
      },
      metadata: {
        contract_version: AGENT_CONTRACT_VERSION,
        request_id: id,
        trace_id: traceId,
        source: "api.skills.run",
        created_at: new Date().toISOString(),
      },
    },
    {
      contract_version: AGENT_CONTRACT_VERSION,
      request_id: id,
      metadata: {
        contract_version: AGENT_CONTRACT_VERSION,
        request_id: id,
        trace_id: traceId,
        source: "api.skills.run",
        created_at: new Date().toISOString(),
      },
    },
  );

  const meta = {
    request_id: agent.request_id,
    trace_id: agent.metadata?.trace_id ?? null,
    success: agent.success,
    error_code: agent.error?.code ?? null,
  };

  if (!agent.success) {
    return NextResponse.json(
      { steps: [], error: agent.error?.message ?? agent.message, ...(agent.error?.hint ? { hint: agent.error.hint } : {}), _agent: meta },
      { status: 200 },
    );
  }

  const run = agent.data as unknown as SkillRun;
  const steps: NormalizedStep[] = inRequestedOrder((run.steps ?? []).map((step) => ({
    ...step,
    readingText: readingTextOf(step),
  })), order);

  return NextResponse.json({ ...run, steps, _agent: meta });
}
