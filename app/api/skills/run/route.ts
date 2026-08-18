/**
 * Run one skill against one context graph.
 *
 * A skill run IS the reading. Until now nothing in the app called `runSkill`, so
 * every "what does it mean" on every screen was an empty state and the build
 * animation was a `setInterval` over beat labels. This is the route that makes
 * those six beats the skill's six real steps.
 *
 * IT IS SYNCHRONOUS ON PURPOSE. The mirror answers a six-step run in ~2.3s, so
 * there is no run id to poll and no stream to consume — measured, not assumed,
 * before this was written. If step count or warehouse latency grows enough to
 * threaten a gateway timeout, this is the seam that would gain a job id; nothing
 * upstream of it would have to change.
 */
import { NextResponse } from "next/server";

import { isFailure, runSkill } from "@/lib/context/client";
import type { SkillRun, SkillStepResult } from "@/lib/context/types";

interface RunRequest {
  skill?: string;
  contextGraphId?: string;
  fromtime?: string;
  totime?: string;
}

/** A step with its reading resolved to the actual sentence. */
export interface NormalizedStep extends SkillStepResult {
  /** The prose for this step, or null when the backend produced none. */
  readingText: string | null;
}

/**
 * Resolve a step's `reading` into text.
 *
 * `reading` is NOT prose — it is a POINTER. A step answers `reading: "h1"` and
 * the sentence lives at `data.h1_interpretation`, one of three tiers the atom
 * computed (h1 the headline, h2/h3 successively deeper). Rendering `reading`
 * directly would print the literal string "h1" on screen.
 *
 * Most steps answer `reading: null` and carry no interpretation at all — the
 * summary, delta and contributor atoms return bare rows. So this returns null
 * far more often than not, and that is the honest answer: the backend computed
 * the figures for that question but wrote no conclusion about them. The caller
 * must render the absence rather than invent a sentence.
 */
function readingTextOf(step: SkillStepResult): string | null {
  const data = step.data;
  if (!data || typeof data !== "object") return null;

  const tiers = step.reading
    ? [`${step.reading}_interpretation`]
    : /* No pointer: fall back to the best tier the atom did produce, headline
         first. A funnel step that forgot its pointer still has an h1. */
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

  /* 200 with a reason, like /api/insight: a thread that cannot be built has to
     say why on screen, and a 500 here would only surface as a generic error. */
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
