/**
 * Single access point for the mock data. Every screen reads through here, so
 * swapping JSON for a real API later means changing this file only — replace the
 * imports with fetches and make the getters async.
 */
import atlasJson from "@/mock/atlas.json";
import surfaceJson from "@/mock/surface.json";
import threadsJson from "@/mock/threads.json";
import libraryJson from "@/mock/library.json";
import severityJson from "@/mock/severity.json";

import type {
  Band,
  DeepenBlock,
  DeferOption,
  FocusLine,
  Guardrail,
  ModelCell,
  ModelTag,
  MoveKeyEntry,
  Movement,
  PlanQuestion,
  ResolveBeat,
  ReviewLine,
  SavedGroup,
  Severity,
  Skill,
  ThreadKind,
  ThreadTypeGroup,
  WorklistItem,
} from "./types";

/* ---------- severity ---------- */

/** Labels only — severity *colour* lives in lib/tokens.ts (SEV_STYLE). */
export const SEV_LABEL = severityJson.severity as Record<Severity, { label: string }>;

/* ---------- atlas ---------- */

export const BANDS = atlasJson.bands as Band[];
export const MOVE_KEY = atlasJson.moveKey as MoveKeyEntry[];
export const DEFER = atlasJson.defer as DeferOption[];

/** Altitudes, in the order the level menu offers them. */
export const LEVELS = BANDS.map((b) => b.altitude);

/* ---------- surface ---------- */

export const GUARDRAILS = surfaceJson.guardrails as Guardrail[];
export const MOVEMENTS = surfaceJson.movements as Movement[];
export const WORKLIST = surfaceJson.worklist as WorklistItem[];
export const MODEL_CELLS = surfaceJson.modelCells as ModelCell[];
export const MODEL_TAGS = surfaceJson.modelTags as Record<
  "metrics" | "slices" | "things",
  ModelTag[]
>;
export const DEEPEN = surfaceJson.deepen as unknown as Record<string, DeepenBlock>;

/* ---------- threads ---------- */

export const REVIEW_LINES = threadsJson.reviewLines as ReviewLine[];
export const FOCUS_LINES = threadsJson.focusLines as FocusLine[];
export const CHURN_ACCOUNTS = threadsJson.churnAccounts as string[];
export const PLAN_Q = threadsJson.planQuestions as unknown as Record<
  ThreadKind,
  PlanQuestion[]
>;
export const RESOLVE = threadsJson.resolveBeats as unknown as Record<
  ThreadKind,
  ResolveBeat[]
>;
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
