
import { NextResponse } from "next/server";

import { openSurface } from "@/lib/agents/workflow-agent";
import { isWorkflow } from "@/lib/derive";
import { RUNNABLE_WORKFLOWS } from "@/lib/types";

export const maxDuration = 300;

export async function GET(request: Request) {
  const url = new URL(request.url);
  const asked = url.searchParams.get("w") ?? "revenue";
  const order = url.searchParams.get("order")?.split("\n").filter(Boolean) ?? undefined;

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

  const result = await openSurface(asked, order);

  if ("error" in result && !("verdict" in result)) {

    return NextResponse.json({ ...result, renderable: false }, { status: 200 });
  }

  return NextResponse.json(result, { status: 200 });
}
