
import { NextResponse } from "next/server";

import { isFailure, runSkill } from "@/lib/context/client";
import type { SkillRun, SkillStepResult } from "@/lib/context/types";

interface RunRequest {
  skill?: string;
  contextGraphId?: string;
  fromtime?: string;
  totime?: string;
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

export async function POST(request: Request) {
  let body: RunRequest;
  try {
    body = (await request.json()) as RunRequest;
  } catch {
    return NextResponse.json({ error: "body must be JSON" }, { status: 400 });
  }

  const { skill, contextGraphId, fromtime, totime } = body;
  if (!skill || !contextGraphId) {
    return NextResponse.json(
      { error: "skill and contextGraphId are required" },
      { status: 400 },
    );
  }

  const result = await runSkill(skill, contextGraphId, {
    ...(fromtime ? { fromtime } : {}),
    ...(totime ? { totime } : {}),
  });


  if (isFailure(result)) {
    return NextResponse.json(
      { steps: [], error: result.error, ...(result.hint ? { hint: result.hint } : {}) },
      { status: 200 },
    );
  }

  const run = result as SkillRun;
  const steps: NormalizedStep[] = (run.steps ?? []).map((step) => ({
    ...step,
    readingText: readingTextOf(step),
  }));

  return NextResponse.json({ ...run, steps });
}
