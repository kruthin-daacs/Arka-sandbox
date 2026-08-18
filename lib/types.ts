/** Domain types for the mock data in /mock/*.json. */

export type Severity = "nominal" | "watchful" | "critical";

/**
 * Which workflow (Atlas node) the surface and its threads are reading. The
 * prototype held this in state; here it is `?w=` on the URL, for the same
 * reason `view` became a route — a workflow is a place you can link to.
 */
export type Workflow = "revenue" | "activation";

/**
 * The workflows this product actually offers.
 *
 * Narrower than `Workflow` on purpose. The workspace models two spaces, but the
 * flow is Revenue end to end — the goal, the movers, the bridge, the judgment
 * skill and the recipe are all revenue's, and Activation was the half-built
 * neighbour that kept turning up in revenue's clothing (its skill answering
 * revenue's plan, its questions in revenue's deepen panel).
 *
 * Kept as a list rather than deleting the `activation` member, because the
 * activation graph is real, its screen still works, and re-offering it is this
 * one line — whereas ripping the union down to a single value would delete
 * working code to express a product decision that may not be permanent.
 *
 * Everything downstream reads this: which Atlas nodes open, which `?w=` values
 * are honoured, which workflows get a plan recipe, and which appear in the
 * assistant's scope.
 */
export const RUNNABLE_WORKFLOWS: Workflow[] = ["revenue"];

/* ---------- atlas ---------- */

export interface AtlasNode {
  id: string;
  name: string;
  goal: string;
  owner: string;
  family: string | null;
  openable: boolean;
  data: "real" | "illustrative" | "deferred";
  severity: Severity | null;
  hero?: boolean;
}

export interface Band {
  altitude: string;
  subtitle: string;
  owner: string;
  cadence: string;
  nodes: AtlasNode[];
  feedsUp?: string[];
  g4?: boolean;
  deferred?: boolean;
}

export interface MoveKeyEntry {
  label: string;
  color: string;
}

export interface DeferOption {
  kind: "snooze" | "reassign" | "dismiss";
  label: string;
}

/* ---------- surface ---------- */

export interface Guardrail {
  id: string;
  label: string;
  val: string;
  sev: Severity;
}

export interface Movement {
  k: string;
  val: string;
  src: string;
  sign: "pos" | "neg";
}

/**
 * One bar of a movement bridge (opening balance → movers → closing balance).
 * `val` is the magnitude the geometry is built from; `label` is what the bar
 * prints, so a zero-height "flat" bar can still say so.
 */
export interface BridgeStep {
  name: string;
  kind: "full" | "pos" | "neg" | "flat";
  val: number;
  label: string;
}

/** A mover's segment composition — share of that mover, plus which segment leads it. */
/* ---------- activation workflow ---------- */

export interface ActGuardrail {
  label: string;
  val: string;
  sev: Severity;
  /** Levels that aren't good or bad, only current — rendered without a severity hue. */
  neutral?: boolean;
}

export interface FunnelStep {
  name: string;
  count: string;
  /** Bar width as a percent of the track's entry cohort. */
  w: number;
  worst?: boolean;
  convAfter?: string;
  convWorst?: boolean;
  /** Review lens only: how many accounts the moved step cost. */
  drop?: string;
  delta?: string;
  deltaKind?: "base" | "held" | "worst";
}

export interface FunnelTrack {
  key: string;
  lab: string;
  meta: string;
  /** Set when the track's headline reads as held rather than neutral. */
  metaTone?: "held";
  steps: FunnelStep[];
}

export interface ActWorklistItem {
  id: string;
  name: string;
  why: string;
  verb: string;
  sev: Severity;
}

export interface WorklistItem {
  id: string;
  name: string;
  why: string;
  sev: Severity;
  verb: string;
  done: string;
}

export interface ModelCell {
  k: string;
  v: string;
  span?: string;
}

export interface ModelTag {
  t: string;
  used: boolean;
}

export interface DeepenChip {
  q: string;
  sev?: Severity;
  gated?: boolean;
}

export interface DeepenBlock {
  title: string;
  chips: DeepenChip[];
  answers: Record<string, string>;
}

/* ---------- threads ---------- */

export type ReviewLineKind =
  | "landed"
  | "churn"
  | "move"
  | "kept"
  | "read"
  | "footnote";

export interface ReviewLine {
  n: string;
  label: string;
  kind: ReviewLineKind;
  val?: string;
  prev?: string;
  delta?: string;
  tone?: "up" | "down" | "flat";
  tag?: string;
}

export type FocusLineKind = "share" | "churn" | "kept" | "read" | "footnote";

export interface FocusLine {
  n: string;
  label: string;
  kind: FocusLineKind;
  val?: string;
  share?: string;
  shareFg?: string;
  fill?: string;
  note?: string;
  tone?: "up" | "down" | "neutral";
  tag?: string;
}

/**
 * One numbered beat of a build plan: the question it answers, what it reads,
 * what it builds, and the atom it renders. The plan *is* the build order, which
 * is why beats are reorderable.
 */
export interface PlanBeat {
  q: string;
  reads: string;
  builds: string;
  atom: string;
}

export interface PlanQuestion {
  tier: string;
  tierClass?: "do" | "out";
  q: string;
  conf: string;
  confKind: "can" | "dir" | "out";
  reads?: string;
  builds?: string;
  outside?: string;
}

export interface ResolveBeat {
  t: string;
  r: string;
}

/* ---------- library (saved threads + pickers) ---------- */

export interface SavedItem {
  title: string;
  meta: string;
  kind: "review" | "focus";
  type?: string;
  fresh?: boolean;
  cur?: boolean;
  updated?: boolean;
  foreign?: boolean;
  /** Which workflow running this thread lands you in; defaults to revenue. */
  wf?: Workflow;
}

export interface SavedGroup {
  ws: string;
  here: boolean;
  items: SavedItem[];
}

export interface ThreadTypeItem {
  label: string;
  kind: "review" | "focus" | "";
  sub: string;
  param?: string;
  parked?: boolean;
}

export interface ThreadTypeGroup {
  group: string;
  items: ThreadTypeItem[];
}

export interface Skill {
  name: string;
  axis: string;
  persist: string;
  runnable?: string;
}

/* ---------- app state ---------- */

export type View = "atlas" | "surface" | "review" | "focus";
export type ThreadKind = "review" | "focus";

/**
 * What a build plan can be opened for.
 *
 * A surface is not a thread — it is not built, saved or listed in the rail — but
 * it IS a recipe of ordered steps, which is what a plan edits. Keeping it out of
 * `ThreadKind` is deliberate: `BuiltThread` must never be able to hold it.
 */
export type PlanKind = ThreadKind | "surface";
export type RowState = "done" | "snoozed" | "dismissed";

export interface Plan {
  kind: PlanKind;
  type: string;
  label: string;
  /** The workflow the plan was opened in — a plan outlives navigation. */
  wf: Workflow;
}

export interface PlanScope {
  workspace: string;
  period: string;
  slice?: string;
  forWhom: string;
}

export interface BuiltThread {
  title: string;
  meta: string;
  kind: ThreadKind;
  /** The workflow this thread reads, so running it from the rail returns here. */
  wf: Workflow;
  built: true;
}
