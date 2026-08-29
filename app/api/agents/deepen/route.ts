
import { NextResponse } from "next/server";

import { AGENT_CONTRACT_VERSION, runAgent } from "@/lib/agents/orchestrator";
import type { Facts } from "@/lib/agents/types";
import { isWorkflow } from "@/lib/derive";

export const maxDuration = 300;

interface DeepenRequest {
  workflow?: string;
  contextGraphId?: string;
  slot?: string;
  question?: string;
  facts?: Facts;
  focus?: { dimension: string; member: string } | null;
}

function normaliseFocus(value: unknown): { dimension: string; member: string } | null {
  if (!value || typeof value !== "object") return null;
  const focus = value as Record<string, unknown>;
  return typeof focus.dimension === "string" && typeof focus.member === "string"
    ? { dimension: focus.dimension, member: focus.member }
    : null;
}

function requestId(request: Request): string {
  return request.headers.get("x-request-id") ?? crypto.randomUUID();
}

// runAgent is not supposed to throw — the whole stack returns failures as data.
// When it does anyway, Next turns it into a bare "Internal Server Error" with no
// body, no reason and no trace id, which is the one thing every other layer here
// is built to avoid. Catch it and answer in the same shape as any other failure.
function crashBody(error: unknown, id: string, traceId?: string) {
  const reason = error instanceof Error ? error.message : String(error);
  console.error(`[agent.crash] ${id} ${reason}`, error);
  return {
    error: `the agent run failed unexpectedly — ${reason}`,
    renderable: false,
    _agent: {
      request_id: id,
      trace_id: traceId ?? null,
      success: false,
      error_code: "AGENT_CRASHED",
    },
  };
}

function legacyBody(agent: Awaited<ReturnType<typeof runAgent>>) {
  const meta = {
    request_id: agent.request_id,
    trace_id: agent.metadata?.trace_id ?? null,
    success: agent.success,
    error_code: agent.error?.code ?? null,
  };

  if (agent.success && agent.data && typeof agent.data === "object" && !Array.isArray(agent.data)) {
    return { ...agent.data, _agent: meta };
  }

  return {
    error: agent.error?.message ?? agent.message,
    renderable: false,
    _agent: meta,
  };
}

export async function POST(request: Request) {
  let body: DeepenRequest;
  try {
    body = (await request.json()) as DeepenRequest;
  } catch {
    return NextResponse.json({ error: "body must be JSON" }, { status: 400 });
  }

  const { workflow, contextGraphId, slot, question, facts } = body;
  const focus = normaliseFocus(body.focus);
  const id = requestId(request);
  const traceId = request.headers.get("x-trace-id") ?? undefined;

  if (!workflow || !isWorkflow(workflow)) {
    return NextResponse.json({ error: "workflow is required and must be one this app models" }, { status: 400 });
  }
  if (!contextGraphId) {
    return NextResponse.json({ error: "contextGraphId is required — an investigation is bound to one graph" }, { status: 400 });
  }
  if (!slot) {
    return NextResponse.json({ error: "slot is required — it decides which specialist answers" }, { status: 400 });
  }
  if (!facts || typeof facts !== "object") {
    return NextResponse.json(
      { error: "facts is required — the investigation starts from the figures already on screen" },
      { status: 400 },
    );
  }


  try {
    const agent = await runAgent(
      {
        contract_version: AGENT_CONTRACT_VERSION,
        request_id: id,
        message: question ?? `Investigate ${slot}.`,
        intent: "deepen",
        constraints: {
          slot,
          ...(focus ? { focus } : {}),
        },
        metadata: {
          contract_version: AGENT_CONTRACT_VERSION,
          request_id: id,
          trace_id: traceId,
          source: "api.agents.deepen",
          created_at: new Date().toISOString(),
        },
      },
      {
        contract_version: AGENT_CONTRACT_VERSION,
        request_id: id,
        workflow,
        context_graph_id: contextGraphId,
        facts,
        metadata: {
          contract_version: AGENT_CONTRACT_VERSION,
          request_id: id,
          trace_id: traceId,
          source: "api.agents.deepen",
          created_at: new Date().toISOString(),
        },
      },
      { limits: { timeoutMs: maxDuration * 1000, maxSteps: 1, maxRetries: 0 } },
    );

    return NextResponse.json(legacyBody(agent), {
      status: 200,
      headers: { "x-agent-trace-id": agent.metadata?.trace_id ?? "" },
    });
  } catch (error) {
    return NextResponse.json(crashBody(error, id, traceId), { status: 500 });
  }
}
