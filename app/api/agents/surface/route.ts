
import { NextResponse } from "next/server";

import { AGENT_CONTRACT_VERSION, runAgent } from "@/lib/agents/orchestrator";
import { isWorkflow } from "@/lib/derive";
import { RUNNABLE_WORKFLOWS } from "@/lib/types";

export const maxDuration = 300;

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

export async function GET(request: Request) {
  const url = new URL(request.url);
  const asked = url.searchParams.get("w") ?? "revenue";
  const order = url.searchParams.get("order")?.split("\n").filter(Boolean) ?? undefined;
  const id = requestId(request);
  const traceId = request.headers.get("x-trace-id") ?? undefined;

  if (!isWorkflow(asked)) {
    return NextResponse.json(
      { error: `"${asked}" is not a workflow this app models` },
      { status: 400 },
    );
  }
  if (!RUNNABLE_WORKFLOWS.includes(asked)) {
    return NextResponse.json(
      { error: `${asked} is not offered by this workspace's flow` },
      { status: 404 },
    );
  }

  try {
    const agent = await runAgent(
      {
        contract_version: AGENT_CONTRACT_VERSION,
        request_id: id,
        message: `Open ${asked} operating surface.`,
        intent: "surface",
        constraints: { ...(order ? { order } : {}) },
        metadata: {
          contract_version: AGENT_CONTRACT_VERSION,
          request_id: id,
          trace_id: traceId,
          source: "api.agents.surface",
          created_at: new Date().toISOString(),
        },
      },
      {
        contract_version: AGENT_CONTRACT_VERSION,
        request_id: id,
        workflow: asked,
        metadata: {
          contract_version: AGENT_CONTRACT_VERSION,
          request_id: id,
          trace_id: traceId,
          source: "api.agents.surface",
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
