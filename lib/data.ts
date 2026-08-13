/**
 * Single access point for the mock data. Every screen reads through here, so
 * swapping JSON for a real API later means changing this file only — replace the
 * imports with fetches and make the getters async.
 */
import activationJson from "@/mock/activation.json";
import atlasJson from "@/mock/atlas.json";
import surfaceJson from "@/mock/surface.json";
import threadsJson from "@/mock/threads.json";
import libraryJson from "@/mock/library.json";
import severityJson from "@/mock/severity.json";

import type {
  ActGuardrail,
  ActWorklistItem,
  Band,
  BridgeStep,
  DeepenBlock,
  DeferOption,
  FocusLine,
  FunnelTrack,
  Guardrail,
  ModelCell,
  ModelTag,
  MoveKeyEntry,
  Movement,
  PlanBeat,
  PlanQuestion,
  ResolveBeat,
  ReviewLine,
  SavedGroup,
  SegComposition,
  Severity,
  Skill,
  ThreadKind,
  ThreadTypeGroup,
  View,
  Workflow,
  WorklistItem,
} from "./types";

/** A model-tag group, keyed the way both workflows' JSON spells it. */
export type ModelTagGroups = Record<
  "metrics" | "slices" | "things",
  ModelTag[]
>;

/* ---------- severity ---------- */

/** Labels only — severity *colour* lives in lib/tokens.ts (SEV_STYLE). */
export const SEV_LABEL = severityJson.severity as Record<
  Severity,
  { label: string }
>;

/* ---------- atlas ---------- */

export const BANDS = atlasJson.bands as Band[];
export const MOVE_KEY = atlasJson.moveKey as MoveKeyEntry[];
export const DEFER = atlasJson.defer as DeferOption[];

/** Altitudes, in the order the level menu offers them. */
export const LEVELS = BANDS.map((b) => b.altitude);

/* ---------- surface ---------- */

export const GUARDRAILS = surfaceJson.guardrails as Guardrail[];

/** Kept as data: the four movers are now drawn as a bridge, not as four cards. */
export const MOVEMENTS = surfaceJson.movements as Movement[];
export const BRIDGE = surfaceJson.bridge as BridgeStep[];
export const SEG_COMPOSITION = surfaceJson.segComposition as SegComposition[];
export const WORKLIST = surfaceJson.worklist as WorklistItem[];
export const MODEL_CELLS = surfaceJson.modelCells as ModelCell[];
export const MODEL_TAGS = surfaceJson.modelTags as ModelTagGroups;
export const DEEPEN = surfaceJson.deepen as unknown as Record<
  string,
  DeepenBlock
>;

/* ---------- activation workflow ---------- */

export const ACT_GUARDRAILS = activationJson.guardrails as ActGuardrail[];
export const ACT_FUNNEL = activationJson.funnel as FunnelTrack[];
export const ACT_WORKLIST = activationJson.worklist as ActWorklistItem[];

/** The same funnel re-lensed to deltas — the analyst voice reads change, not level. */
export const ACT_REVIEW_FUNNEL = activationJson.reviewFunnel as FunnelTrack[];
export const ACT_MODEL_TAGS = activationJson.modelTags as ModelTagGroups;

/** The model a build plan draws on, by workflow. */
export function modelTagsFor(wf: Workflow): ModelTagGroups {
  return wf === "activation" ? ACT_MODEL_TAGS : MODEL_TAGS;
}

/* ---------- threads ---------- */

export const REVIEW_LINES = threadsJson.reviewLines as ReviewLine[];
export const REVIEW_BRIDGE = threadsJson.reviewBridge as BridgeStep[];
export const FOCUS_LINES = threadsJson.focusLines as FocusLine[];
export const CHURN_ACCOUNTS = threadsJson.churnAccounts as string[];

/**
 * Kept as data: the plan overlay now offers a reorderable beat list rather than
 * a read-only tier/confidence table, so nothing renders these. They remain the
 * written-down recipe each thread kind answers.
 */
export const PLAN_Q = threadsJson.planQuestions as unknown as Record<
  ThreadKind,
  PlanQuestion[]
>;

/**
 * Plan recipes and resolve narration are keyed `kind:workflow` — a Review of
 * Activation reads a different funnel than a Review of Revenue. Lookups fall
 * back to the bare kind, then to review:revenue.
 */
export const PLAN_BEATS = threadsJson.planBeats as unknown as Record<
  string,
  PlanBeat[]
>;
export const ADDABLE_BEATS = threadsJson.addableBeats as unknown as Record<
  Workflow,
  PlanBeat[]
>;
export const RESOLVE = threadsJson.resolveBeats as unknown as Record<
  string,
  ResolveBeat[]
>;

/** Beats for a recipe, in build order. Never empty. */
export function planBeatsFor(kind: ThreadKind, wf: Workflow): PlanBeat[] {
  const recipe =
    PLAN_BEATS[`${kind}:${wf}`] ??
    PLAN_BEATS[`${kind}:revenue`] ??
    PLAN_BEATS["review:revenue"];
  return recipe.map((b) => ({ ...b }));
}

export function resolveBeatsFor(kind: ThreadKind, wf: Workflow): ResolveBeat[] {
  return RESOLVE[`${kind}:${wf}`] ?? RESOLVE[kind] ?? [];
}

/**
 * What each screen narrates while it assembles itself, one line per step, in
 * build order. Keyed `view:workflow` — a Review of Activation builds different
 * things than a Review of Revenue — and the length of the list IS the number of
 * steps that screen builds in.
 */
export const BUILD_BEATS = threadsJson.buildBeats as unknown as Record<
  string,
  string[]
>;

export function buildBeatsFor(view: View, wf: Workflow): string[] {
  return BUILD_BEATS[`${view}:${wf}`] ?? BUILD_BEATS[`${view}:revenue`] ?? [];
}

/** The scope a plan can be re-pointed at. */
export const PERIODS = threadsJson.periods as string[];
export const FORWHOM = threadsJson.forWhom as string[];

/* ---------- library ---------- */

export const SAVED = libraryJson.savedViews as SavedGroup[];
export const THREAD_TYPES = libraryJson.threadTypes as ThreadTypeGroup[];
export const SKILLS = libraryJson.skills as Skill[];

/** skill name -> [thread kind, label]; JSON widens the tuple, so re-narrow it here. */
export const SKILL_MAP = libraryJson.skillMap as unknown as Record<
  string,
  [ThreadKind, string]
>;
