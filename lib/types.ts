/** Domain types for the mock data in /mock/*.json. */

export type Severity = "nominal" | "watchful" | "critical";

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
export type RowState = "done" | "snoozed" | "dismissed";

export interface Plan {
  kind: ThreadKind;
  type: string;
  label: string;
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
  built: true;
}
