"use client";

/**
 * Running a skill from the browser, through /api/skills/run.
 *
 * A skill run is the only thing in the app that produces a READING — a sentence
 * about what the figures mean, rather than the figures. Everything else on a
 * thread is a chart.
 */

/** One step of a run, as /api/skills/run normalizes it. */
export interface SkillStep {
  step: number;
  tier: string | null;
  question: string | null;
  atom: string;
  status: string;
  reason?: string;
  metric_name?: string | null;
  dimension?: string | null;
  /**
   * The reading TIER the recipe asked for (`h1`), not the prose. A pointer into
   * the atom's response, passed through so a card can say "a reading was asked
   * for and none was written" — which is different from never asking.
   */
  reading?: string | null;
  /** The step's prose, already resolved from the `reading` pointer. Usually null. */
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

/**
 * The steps that actually said something, in order.
 *
 * Most steps answer with figures and no prose (only the funnel atom writes an
 * interpretation today), so a run of six steps typically yields one reading. The
 * caller must be able to tell "the run produced no reading" from "the run
 * failed", which is why this never invents a fallback sentence.
 */
export function readingsOf(steps: SkillStep[]): SkillStep[] {
  return steps.filter((s) => s.readingText !== null);
}

/** Steps the service admits it has not built yet. */
export function unimplementedOf(steps: SkillStep[]): SkillStep[] {
  return steps.filter((s) => s.status === "not_implemented");
}
