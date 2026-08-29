
import { NextResponse } from "next/server";

import { AGENT_CONTRACT_VERSION, runAgent } from "@/lib/agents/orchestrator";
import type { AtomQuery } from "@/lib/context/client";

interface AtomRequest extends Partial<AtomQuery> {
  atomId?: string;
  insightType?: string;
}

export async function handleAtom(request: Request, persist: boolean) {
  let body: AtomRequest;
  try {
    body = (await request.json()) as AtomRequest;
  } catch {
    return NextResponse.json({ error: "body must be JSON" }, { status: 400 });
  }

  const { atomId, insightType, fromtime, totime, ...rest } = body;
  if (!fromtime || !totime) {
    return NextResponse.json(
      { error: "fromtime and totime are required" },
      { status: 400 },
    );
  }

  const id = request.headers.get("x-request-id") ?? crypto.randomUUID();
  const traceId = request.headers.get("x-trace-id") ?? undefined;
  const agent = await runAgent(
    {
      contract_version: AGENT_CONTRACT_VERSION,
      request_id: id,
      message: persist ? "Materialize atomic insight." : "Query atomic insight.",
      intent: persist ? "materialize_atom" : "query_atom",
      constraints: {
        ...(atomId ? { atomId } : {}),
        ...(insightType ? { insightType } : {}),
        fromtime,
        totime,
        ...rest,
      },
      metadata: {
        contract_version: AGENT_CONTRACT_VERSION,
        request_id: id,
        trace_id: traceId,
        source: persist ? "api.atoms.materialize" : "api.atoms.query",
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
        source: persist ? "api.atoms.materialize" : "api.atoms.query",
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
      { data: null, error: agent.error?.message ?? agent.message, ...(agent.error?.hint ? { hint: agent.error.hint } : {}), _agent: meta },
      { status: 200, headers: { "x-agent-trace-id": agent.metadata?.trace_id ?? "" } },
    );
  }

  const data = agent.data;
  if (data && typeof data === "object" && !Array.isArray(data) && "pending" in data) {
    return NextResponse.json({
      data: null,
      pending: true,
      error: typeof data.message === "string" ? data.message : "atom is cataloged but not implemented yet",
      _agent: meta,
    }, { headers: { "x-agent-trace-id": agent.metadata?.trace_id ?? "" } });
  }

  return NextResponse.json(
    data && typeof data === "object" && !Array.isArray(data) ? { ...data, _agent: meta } : { data, _agent: meta },
    { headers: { "x-agent-trace-id": agent.metadata?.trace_id ?? "" } },
  );
}
