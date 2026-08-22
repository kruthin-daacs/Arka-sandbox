
import { NextResponse } from "next/server";

import { routeFor, tapFlag } from "@/lib/agents/workflow-agent";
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

export async function POST(request: Request) {
  let body: DeepenRequest;
  try {
    body = (await request.json()) as DeepenRequest;
  } catch {
    return NextResponse.json({ error: "body must be JSON" }, { status: 400 });
  }

  const { workflow, contextGraphId, slot, question, facts } = body;
  const focus = normaliseFocus(body.focus);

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


  if (!routeFor(slot, focus)) {
    return NextResponse.json(
      { error: `nothing is routed for a tap on "${slot}"`, routed: false },
      { status: 200 },
    );
  }

  const result = await tapFlag({
    workflow,
    contextGraphId,
    slot,
    question: question ?? "",
    facts,
    focus: focus ?? null,
  });

  if ("error" in result && !("verdict" in result)) {
    return NextResponse.json({ ...result, renderable: false }, { status: 200 });
  }

  return NextResponse.json(result, { status: 200 });
}
