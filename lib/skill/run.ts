"use client";


export interface SkillStep {
  step: number;
  tier: string | null;
  question: string | null;
  atom: string;
  status: string;
  reason?: string;
  metric_name?: string | null;
  dimension?: string | null;

  reading?: string | null;
  readingText: string | null;
  data?: unknown;
}

export interface SkillRunResult {
  steps: SkillStep[];
  error: string | null;
  hint?: string;
  spaceName?: string | null;
  period?: { timegrain: string; fromtime: string; totime: string };
}

export async function runSkillViaApi(input: {
  skill: string;
  contextGraphId: string;
  fromtime?: string;
  totime?: string;
  order?: string[];
}): Promise<SkillRunResult> {
  let response: Response;
  try {
    response = await fetch("/api/skills/run", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(input),
      cache: "no-store",
    });
  } catch (error) {
    return { steps: [], error: (error as Error).message };
  }

  if (!response.ok) {
    return { steps: [], error: `the skill endpoint answered ${response.status}` };
  }

  try {
    const body = (await response.json()) as Partial<SkillRunResult>;
    return {
      steps: Array.isArray(body.steps) ? body.steps : [],
      error: body.error ?? null,
      ...(body.hint ? { hint: body.hint } : {}),
      ...(body.period ? { period: body.period } : {}),
      ...(body.spaceName ? { spaceName: body.spaceName } : {}),
    };
  } catch {
    return { steps: [], error: "the skill endpoint returned a non-JSON body" };
  }
}


export function readingsOf(steps: SkillStep[]): SkillStep[] {
  return steps.filter((s) => s.readingText !== null);
}

export function unimplementedOf(steps: SkillStep[]): SkillStep[] {
  return steps.filter((s) => s.status === "not_implemented");
}
