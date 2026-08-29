import { NextResponse } from "next/server";

import { loadAgentDashboardMetrics } from "@/lib/agents/metrics";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const limit = Number(url.searchParams.get("limit") ?? 500);
  const metrics = await loadAgentDashboardMetrics(Number.isFinite(limit) ? limit : 500);
  return NextResponse.json(metrics, { status: 200 });
}
