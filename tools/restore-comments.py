#!/usr/bin/env python3
"""
Re-apply the source comments that something in this working environment keeps
stripping out of every file it touches.

Two kinds of file:

  CLEAN   — files whose only difference from HEAD was the stripping, so the
            committed version is the truth. Restored with `git checkout --`.
  PATCHED — files this branch genuinely changed, so HEAD cannot be used.
            Comments are re-inserted at anchors, idempotently: an insertion
            whose comment is already present is skipped, and a missing anchor
            warns instead of failing, so the script stays usable as the code
            moves on.

Run from the repo root:  python3 tools/restore-comments.py
"""
import re
import subprocess
import sys

CLEAN = [
    "app/auth", "app/login/page.tsx", "app/page.tsx", "components/BuildingRow.tsx",
    "components/ThreadIcon.tsx", "components/auth", "components/screens/Atlas.tsx",
    "components/screens/FocusThread.tsx", "lib/auth/domain.ts", "lib/css.ts",
    "lib/supabase", "lib/useAnnotations.ts", "next.config.mjs",
]

# file -> [(anchor, comment_to_put_before_it)]
BEFORE = {}
# file -> [(find, replace)] for comments that sit inside a construct
INSIDE = {}

def before(f, *pairs):
    BEFORE.setdefault(f, []).extend(pairs)

def inside(f, *pairs):
    INSIDE.setdefault(f, []).extend(pairs)

# ---------------------------------------------------------------- lib/tokens.ts
before("lib/tokens.ts",
("export interface SeverityStyle {", """/**
 * Presentation tokens. These are `var(--x)` references, resolved by the palette
 * block in app/globals.css — so retuning the product's colour means editing that
 * one block, not this file and not the components.
 *
 * Severity styling used to live in mock/severity.json. Colour is not data (a
 * real API would never return #B4342B), so it moved here; severity.json keeps
 * only the labels, which are.
 */
"""),
("export const TONE = {", "/** Direction a number moved. Reserved strictly for data meaning. */\n"),
("export const MARK: Record<string, string> = {", """/**
 * Named fills for chart marks, referenced from mock data by key so the JSON
 * stays free of hex values.
 */
"""),
("export const SEGMENT_MARK =", """/**
 * The three segments, darkest-first, for stacked composition bars. A segment's
 * share of a mover is a quantity, not a verdict, so these are graded neutrals —
 * the finding is over-indexing against the share of book, read off the bar.
 */
"""),
("export const DELTA_STYLE = {", "/** How a funnel step's conversion moved between periods. */\n"),
)
inside("lib/tokens.ts",
('  neutral: "var(--ink-3)",\n  base:',
 '  neutral: "var(--ink-3)",\n  /** Bridge balances and flat movers — quantities, not judgements. */\n  base:'),
)

# ----------------------------------------------------------------- lib/types.ts
before("lib/types.ts",
("export type Severity =", "/** Domain types for the mock data in /mock/*.json. */\n\n"),
("export type Workflow =", """/**
 * Which workflow (Atlas node) the surface and its threads are reading. The
 * prototype held this in state; here it is `?w=` on the URL, for the same
 * reason `view` became a route — a workflow is a place you can link to.
 */
"""),
("export interface AtlasNode {", "/* ---------- atlas ---------- */\n\n"),
("export interface Guardrail {", "/* ---------- surface ---------- */\n\n"),
("export interface BridgeStep {", """/**
 * One bar of a movement bridge (opening balance → movers → closing balance).
 * `val` is the magnitude the geometry is built from; `label` is what the bar
 * prints, so a zero-height "flat" bar can still say so.
 */
"""),
("export interface SegComposition {", "/** A mover's segment composition — share of that mover, plus which segment leads it. */\n"),
("export interface ActGuardrail {", "/* ---------- activation workflow ---------- */\n\n"),
("export type ReviewLineKind =", "/* ---------- threads ---------- */\n\n"),
("export interface PlanBeat {", """/**
 * One numbered beat of a build plan: the question it answers, what it reads,
 * what it builds, and the atom it renders. The plan *is* the build order, which
 * is why beats are reorderable.
 */
"""),
("export interface SavedItem {", "/* ---------- library (saved threads + pickers) ---------- */\n\n"),
("export type View =", "/* ---------- app state ---------- */\n\n"),
)
inside("lib/types.ts",
("  sev: Severity;\n  neutral?: boolean;",
 "  sev: Severity;\n  /** Levels that aren't good or bad, only current — rendered without a severity hue. */\n  neutral?: boolean;"),
("  count: string;\n  w: number;",
 "  count: string;\n  /** Bar width as a percent of the track's entry cohort. */\n  w: number;"),
("  convWorst?: boolean;\n  drop?: string;",
 "  convWorst?: boolean;\n  /** Review lens only: how many accounts the moved step cost. */\n  drop?: string;"),
('  meta: string;\n  metaTone?: "held";',
 '  meta: string;\n  /** Set when the track\'s headline reads as held rather than neutral. */\n  metaTone?: "held";'),
("  foreign?: boolean;\n  wf?: Workflow;",
 "  foreign?: boolean;\n  /** Which workflow running this thread lands you in; defaults to revenue. */\n  wf?: Workflow;"),
("  label: string;\n  wf: Workflow;",
 "  label: string;\n  /** The workflow the plan was opened in — a plan outlives navigation. */\n  wf: Workflow;"),
("  kind: ThreadKind;\n  wf: Workflow;\n  built: true;",
 "  kind: ThreadKind;\n  /** The workflow this thread reads, so running it from the rail returns here. */\n  wf: Workflow;\n  built: true;"),
)

# ------------------------------------------------------------------ lib/data.ts
before("lib/data.ts",
("import activationJson", """/**
 * Single access point for the mock data. Every screen reads through here, so
 * swapping JSON for a real API later means changing this file only — replace the
 * imports with fetches and make the getters async.
 */
"""),
("export type ModelTagGroups", "/** A model-tag group, keyed the way both workflows' JSON spells it. */\n"),
("export const SEV_LABEL", "/* ---------- severity ---------- */\n\n/** Labels only — severity *colour* lives in lib/tokens.ts (SEV_STYLE). */\n"),
("export const BANDS", "/* ---------- atlas ---------- */\n\n"),
("export const LEVELS", "/** Altitudes, in the order the level menu offers them. */\n"),
("export const GUARDRAILS", "/* ---------- surface ---------- */\n\n"),
("export const MOVEMENTS", "/** Kept as data: the four movers are now drawn as a bridge, not as four cards. */\n"),
("export const ACT_GUARDRAILS", "/* ---------- activation workflow ---------- */\n\n"),
("export const ACT_REVIEW_FUNNEL", "/** The same funnel re-lensed to deltas — the analyst voice reads change, not level. */\n"),
("export function modelTagsFor", "/** The model a build plan draws on, by workflow. */\n"),
("export const REVIEW_LINES", "/* ---------- threads ---------- */\n\n"),
("export const PLAN_Q", """/**
 * Kept as data: the plan overlay now offers a reorderable beat list rather than
 * a read-only tier/confidence table, so nothing renders these. They remain the
 * written-down recipe each thread kind answers.
 */
"""),
("export const PLAN_BEATS", """/**
 * Plan recipes and resolve narration are keyed `kind:workflow` — a Review of
 * Activation reads a different funnel than a Review of Revenue. Lookups fall
 * back to the bare kind, then to review:revenue.
 */
"""),
("export function planBeatsFor", "/** Beats for a recipe, in build order. Never empty. */\n"),
("export const PERIODS", "/** The scope a plan can be re-pointed at. */\n"),
("export const SAVED", "/* ---------- library ---------- */\n\n"),
("export const SKILL_MAP", "/** skill name -> [thread kind, label]; JSON widens the tuple, so re-narrow it here. */\n"),
)

# ---------------------------------------------------------------- lib/derive.ts
before("lib/derive.ts",
("import {\n  ACT_FUNNEL", """/**
 * Ported from the prototype's `renderVals()`. That function flattened
 * everything into one ~288-key props bag; here it is split into focused,
 * typed selectors that each screen calls for just what it renders.
 *
 * The colour arithmetic is reproduced exactly — this is presentation logic that
 * belongs in code, not in the JSON (which is why the mock files hold labels and
 * numbers and these functions decide how they look).
 */
"""),
("export const IS_COPILOT", """/**
 * The prototype shipped a "stance" seam (copilot vs neutral scorecard) with the
 * copilot branch hard-wired on; the scorecard branch was never reachable. Kept
 * as a named constant so the seam stays visible.
 */
"""),
("const VIEW_LABELS", "/* ---------- meta annotation strip ---------- */\n\n"),
("export const RUNNABLE_WORKFLOWS", """/* ---------- workflow ---------- */

/**
 * Which Atlas nodes open onto a live surface. Everything else on the map is
 * drawn and named but not yet walkable.
 */
"""),
("export function deriveWorkflowChrome", """/**
 * The two workflows read at different altitudes and cadences, and that changes
 * the words around every screen — the crumb, the period, the thread title.
 */
"""),
("const OWNED_NODES", "/* ---------- atlas ---------- */\n\n"),
("export function deriveGuardrails", "/* ---------- surface ---------- */\n\n"),
("const BRIDGE_BASELINE", """/* ---------- movement bridge ---------- */

/**
 * Geometry for a movement bridge: an opening balance, the movers that changed
 * it, and the closing balance. Each mover's bar is *floated* — it starts where
 * the running total stood — so the picture reconciles rather than just ranks.
 *
 * Laid out in the prototype's 560x242 design space and emitted as percentages,
 * so the chart scales with its column while bar widths stay fixed.
 */
"""),
("export function deriveBridge", "/** `scale` is px per unit — the caller tunes it so the tallest bar fits. */\n"),
("export function deriveSurfaceBridge", "/** The live surface's bridge: this period's opening -> movers -> closing. */\n"),
("export function deriveReviewBridge", """/**
 * The review's bridge reads one level up: not the movers themselves but how
 * *net-new* changed, so the bars are deltas against the prior period.
 */
"""),
("export function deriveSegComposition", """/**
 * Each mover's segment composition. The stacked bar answers "who did this
 * move?" — and over-indexing against the 40% share of book is the finding.
 */
"""),
("export function movementList", "/** Kept for the record: the movers as a flat list, which no screen draws now. */\n"),
("export function deriveActGuardrails", "/* ---------- activation workflow ---------- */\n\n"),
("function mapFunnel", """/**
 * A funnel track, by motion. `lens` decides what the worst step is marked as:
 * on the live surface it is the biggest leak ("worst"), in the review it is the
 * step that changed ("moved") — same bar, different question.
 */
"""),
("export const ACT_REVIEW_CARDS", "/** The Activation review is four cards, revealed in order rather than eight rows. */\n"),
("export function deriveWorklist(", """/**
 * `steady` is the resting state: nothing needs attention this period, so the
 * worklist reads as an empty state rather than an empty list.
 */
"""),
("export function deriveDeepen", "/* ---------- deepening panel ---------- */\n\n"),
("export function deriveReviewRows", "/* ---------- review thread ---------- */\n\n"),
("export function deriveFocusRows", "/* ---------- focus thread ---------- */\n\n"),
("export function isThreadBuilding", "/** A thread is still assembling while its rows have not all revealed. */\n"),
("export type IconType", "/* ---------- rail + saved threads ---------- */\n\n"),
("export function derivePlan", "/* ---------- build-plan overlay ---------- */\n\n"),
("export function deriveSavedGroups", """/**
 * Threads are "empty" when the demo toggle forces it, or when there genuinely
 * are none saved — both land on the same empty state.
 */
"""),
)
inside("lib/derive.ts",
("    shortName: activation",
 "    /** Short form, used where a thread title needs the workflow not the node. */\n    shortName: activation"),
("    nowNoun: activation",
 "    /** Same period, phrased for prose rather than for a label. */\n    nowNoun: activation"),
("    showModelBtn: !activation,",
 "    /** Model view is written up for Revenue only; Activation's is still a stub. */\n    showModelBtn: !activation,"),
("    } else {\n      top = BRIDGE_BASELINE - cum * scale - 1.5;",
 "    } else {\n      /* A mover that didn't move still gets a mark, drawn as a rule on the\n         running total — \"flat\" is an answer, not an absence. */\n      top = BRIDGE_BASELINE - cum * scale - 1.5;"),
("      resolved: done || dismissed,",
 """      /**
       * The prototype gated the result line on `done` alone, so the
       * 'Snoozed 3 days' / 'Dismissed' branches of doneLabel below could never
       * render. Any resolved row shows its outcome.
       */
      resolved: done || dismissed,"""),
("  const beatRows = st.planBeats.map",
 "  /* The plan IS the build order, so beats are numbered by position and the\n     arrows move them. Bounds live here, not in the click handlers. */\n  const beatRows = st.planBeats.map"),
('    dedupShow:\n      plan.kind === "review" &&',
 """    /**
     * A Monthly review of Revenue already exists in Your threads, so building a
     * second one silently would leave two near-identical threads side by side.
     * The banner offers the one you have before it offers a duplicate.
     */
    dedupShow:
      plan.kind === "review" &&"""),
)

# ---------------------------------------------------------------- lib/store.tsx
before("lib/store.tsx",
("const VIEW_PATH", """/* ------------------------------------------------------------------ *
 * view <-> route
 *
 * In the prototype `view` was one more field in a 28-field state bag. Here it
 * is the URL, which is what makes back/forward and deep links work.
 * ------------------------------------------------------------------ */

"""),
("const WF_PARAM", """/**
 * Which workflow a screen is reading rides along on the URL as `?w=`, for the
 * same reason `view` became a route: a surface for Activation and a surface for
 * Revenue are two different places, and both should survive a refresh, a
 * back button and a pasted link. Revenue is the default, so its URLs stay clean.
 */
"""),
("interface AppState {", """/* ------------------------------------------------------------------ *
 * state
 * ------------------------------------------------------------------ */

"""),
("const DEFER_TO_ROW_STATE", """/**
 * Bug fix carried over from the prototype: it stored the raw menu kind
 * ('snooze' / 'dismiss') but every read compared against 'snoozed' /
 * 'dismissed', so Snooze and Dismiss silently did nothing there — only
 * Reassign worked. The state comment documented the intended values, so we
 * map to those. Reassign still resolves the row outright.
 */
"""),
("  const startResolve = useCallback(", "  /* ---- timed sequences ---- */\n\n"),
)
inside("lib/store.tsx",
("  planBeats: PlanBeat[];\n  beatPicker: boolean;",
 "  /** The plan being composed, and its beats — the beats are edited, so they\n      live beside the plan rather than being re-derived from the recipe. */\n  planBeats: PlanBeat[];\n  beatPicker: boolean;"),
("  demoEmpty: boolean;\n  demoSteady: boolean;\n}",
 "  /* Demo toggles for the two resting states, driven from the annotation strip. */\n  demoEmpty: boolean;\n  demoSteady: boolean;\n}"),
("  onBeatUp: (i: number) => void;",
 "  // plan beats (the plan is the build order, so it is reorderable)\n  onBeatUp: (i: number) => void;"),
("  demoSelected: () => void;",
 "  // annotation-strip demo jumps\n  demoSelected: () => void;"),
("  onDemoEmpty: () => void;",
 "  /* Handlers are prefixed because `demoEmpty`/`demoSteady` are state fields. */\n  onDemoEmpty: () => void;"),
("    const welcome = new URLSearchParams",
 "    /* A freshly registered account lands on /atlas?welcome=1, which is what turns\n       on the first-run teaching header and, in turn, the surface guide. */\n    const welcome = new URLSearchParams"),
("  const go = useCallback(\n    (v: View,",
 "  /** Navigate, carrying the workflow. Defaults to wherever we already are. */\n  const go = useCallback(\n    (v: View,"),
('      const wf: Workflow = kind === "focus" ? "revenue" : workflow;',
 '      /* A Focus is always a slice of the book, so it stays in Revenue; every\n         other thread type is a thread about wherever you are standing. */\n      const wf: Workflow = kind === "focus" ? "revenue" : workflow;'),
("        modelCollapsed: true,",
 "        /* Collapsed on open: the beats are the point, the model is the receipt. */\n        modelCollapsed: true,"),
('  useEffect(() => {\n    if ((view === "review" || view === "focus") && state.threadReveal === 0) {',
 """  /* ---- handlers (ported 1:1 from the prototype class) ---- */

  /**
   * Threads stagger their rows in via `threadReveal`. In the prototype a thread
   * was only reachable through a handler, so the animation always got kicked
   * off; now that threads are real URLs, a deep link or refresh would land on
   * a thread with every row still at opacity 0. Starting it here covers both
   * routes into a thread.
   */
  useEffect(() => {
    if ((view === "review" || view === "focus") && state.threadReveal === 0) {"""),
("    const moveBeat =",
 "    /** Reorder or drop a beat, keeping the list in bounds. */\n    const moveBeat ="),
("        if (!isWorkflow(id)) return;",
 "        /* Only the two written-up workflows open; the rest of the map is\n           drawn and named but not walkable yet. */\n        if (!isWorkflow(id)) return;"),
("      onDedupOpen: () => {",
 '      /* "Open it" — the existing thread, rather than a near-duplicate of it. */\n      onDedupOpen: () => {'),
("      onDedupBuildNew: () =>",
 '      /* "Build a new one" — dismisses the banner and leaves the plan standing. */\n      onDedupBuildNew: () =>'),
("      onOpenFocus: () => {",
 "      /* A Focus is always pulled out of the Revenue book, whichever review\n         it was reached from. */\n      onOpenFocus: () => {"),
("      demoSelected: () => {",
 "      /* The demo jumps name Revenue's blocks and rows, so they land there\n         rather than pointing at a block the current workflow hasn't got. */\n      demoSelected: () => {"),
)

# ------------------------------------------------------------- chart components
before("components/MovementBridge.tsx",
("export function MovementBridge", """/**
 * A movement bridge: opening balance, the movers that changed it, closing
 * balance. Each mover floats at the running total and a dashed connector
 * carries that total across the gap, so the chart reconciles left to right
 * instead of just ranking four numbers.
 *
 * Geometry (percent lefts, px tops) comes from `deriveBridge`; this only draws.
 */
"""),
)
inside("components/MovementBridge.tsx",
("      <div style={s`position:absolute;left:4%",
 "      {/* baseline */}\n      <div style={s`position:absolute;left:4%"),
)

before("components/FunnelTracks.tsx",
("export function FunnelTracks", """/**
 * The activation funnel, split by motion — self-serve beside sales-led. Two
 * tracks side by side is the whole argument: a step that leaks on one track and
 * clears on the other is a path problem, not a product problem.
 *
 * `deltas` switches lens. Without it each step states its level; with it each
 * step also carries how its conversion moved, so the same bars answer "which
 * step moved?" rather than "where is the biggest leak?".
 */
"""),
)

# ------------------------------------------------------------ PlanOverlay + AppShell
before("components/PlanOverlay.tsx",
("export function PlanOverlay", """/**
 * The build plan. Not a preview of a result — the editable object itself: a
 * numbered list of beats, in the order they will be built, which you can
 * reorder, drop from, and add to before anything is assembled.
 */
"""),
)
inside("components/PlanOverlay.tsx",
("        <div style={s`padding:16px 20px 14px;border-bottom",
 "        {/* header: type · lead · generated title (✎ renames, doesn't author) */}\n        <div style={s`padding:16px 20px 14px;border-bottom"),
("        {plan.resolving && (",
 "        {/* RESOLVING — beats land one by one, then the plan settles */}\n        {plan.resolving && ("),
("              <div style={s`display:flex;align-items:center;gap:9px;flex-wrap:wrap;margin-bottom:12px`}>",
 "              {/* scope: editing any of these re-plans the thread */}\n              <div style={s`display:flex;align-items:center;gap:9px;flex-wrap:wrap;margin-bottom:12px`}>"),
("              {plan.dedupShow && (",
 "              {/* dedup banner · only when a thread like this already exists.\n                  Continue with the one you have, or say you meant a new one. */}\n              {plan.dedupShow && ("),
("              {plan.beatRows.map",
 "              {/* the beats, in build order */}\n              {plan.beatRows.map"),
("              <div style={s`margin-top:14px;border:1px solid var(--accent-bd)",
 "              {/* semantic model scope (collapsed by default — the receipt, not the point) */}\n              <div style={s`margin-top:14px;border:1px solid var(--accent-bd)"),
("            <div style={s`display:flex;align-items:center;justify-content:flex-end;gap:8px;padding:13px 20px",
 "            {/* footer */}\n            <div style={s`display:flex;align-items:center;justify-content:flex-end;gap:8px;padding:13px 20px"),
)

inside("components/AppShell.tsx",
("function Rail() {\n  const app = useApp();",
 "function Rail() {\n  const app = useApp();\n  // No brand mark here — the global header directly above already carries it.\n  // This is an action rail, not a workspace switcher."),
("      <div style={s`margin-left:auto;position:relative`}>",
 "      {/* The ⌘K jump-to bar was disabled in the prototype (sc-if false) — it\n          returns when entities resolve across the map. */}\n      <div style={s`margin-left:auto;position:relative`}>"),
("              {DEV_AUTH_BYPASS ? (",
 "              {/* With auth off there is no session to end, and signing out\n                  would land on a /login that has no project behind it. Say so\n                  instead of offering a button that strands you. */}\n              {DEV_AUTH_BYPASS ? ("),
('              <form action="/auth/signout" method="post">',
 # A JSX comment is not a valid expression inside the ternary branch this form
 # now sits in, so this one stays a plain block comment.
 '              /* POST so no prefetch or stray GET can sign someone out. */\n              <form action="/auth/signout" method="post">'),
)

# ---------------------------------------------------------------------- screens
before("components/screens/Surface.tsx",
("export function Surface", """/**
 * Screen 2 — the live operating surface for one workflow. Two are written up:
 * Revenue engine (Company altitude, monthly) and Activation (Functional,
 * weekly). Both speak in the mirror voice: what the levels are right now.
 * Change belongs to a Review thread.
 */
"""),
("function RevenueSurface", """/* ------------------------------------------------------------------ *
 * Revenue engine — a goal, the movers behind it, and today's worklist
 * ------------------------------------------------------------------ */

"""),
("function ActivationSurface", """/* ------------------------------------------------------------------ *
 * Activation — a rate against target, the funnel by motion, who is stuck
 * ------------------------------------------------------------------ */

"""),
)
inside("components/screens/Surface.tsx",
("  const modelOpen = app.modelView",
 "  /* Model view is only written up for Revenue, so leaving Activation can't\n     strand you in an empty one. */\n  const modelOpen = app.modelView"),
("      <div style={s`display:flex;align-items:center;gap:12px;margin-bottom:18px`}>",
 "      {/* surface header: breadcrumb · Atlas · Model view */}\n      <div style={s`display:flex;align-items:center;gap:12px;margin-bottom:18px`}>"),
("      {app.surfaceGuide && (",
 "      {/* first-thread guide (one-time; walked-to-once, not permanent furniture) */}\n      {app.surfaceGuide && ("),
("      {modelOpen && (",
 "      {/* MODEL VIEW (alternate full-screen state) */}\n      {modelOpen && ("),
("      <div style={s`display:flex;flex-direction:column;gap:14px;min-width:0`}>",
 "      {/* MONITOR REGISTER column */}\n      <div style={s`display:flex;flex-direction:column;gap:14px;min-width:0`}>"),
("        {steady && (",
 "        {/* resting state: nothing needs attention */}\n        {steady && ("),
("        {IS_COPILOT && !steady && (",
 "        {/* lead insight (loudness/ordering only — existing signals surfaced) */}\n        {IS_COPILOT && !steady && ("),
('        <div\n          onClick={() => app.onSelectBlock("goal")}',
 '        {/* goal + factor + guardrails (selectable block) */}\n        <div\n          onClick={() => app.onSelectBlock("goal")}'),
("          {app.promoted.goal && (",
 "          {/* promoted attachment (your-view only) */}\n          {app.promoted.goal && ("),
("        <div style={s`background:var(--sunk);border:1px solid var(--border);border-radius:14px;padding:16px 18px`}>",
 "        {/* What's moving — the bridge, then who moved it */}\n        <div style={s`background:var(--sunk);border:1px solid var(--border);border-radius:14px;padding:16px 18px`}>"),
("              <div style={s`display:grid;grid-template-columns:repeat(2,1fr);gap:12px;margin-top:12px;padding-top:12px;border-top:1px solid var(--border-2)`}>",
 "              {/* who moved it — each mover's segment composition, so an\n                  over-indexed segment is visible without opening a Focus */}\n              <div style={s`display:grid;grid-template-columns:repeat(2,1fr);gap:12px;margin-top:12px;padding-top:12px;border-top:1px solid var(--border-2)`}>"),
("      <div style={s`display:flex;flex-direction:column;gap:0;background:var(--surface)",
 "      {/* ACT REGISTER column (worklist) */}\n      <div style={s`display:flex;flex-direction:column;gap:0;background:var(--surface)"),
("                    <button\n                      onClick={() => app.onRowAct(w.id)}",
 "                    {/* one primary verb */}\n                    <button\n                      onClick={() => app.onRowAct(w.id)}"),
("                      <button\n                        onClick={() => app.onToggleMenu(w.id)}",
 "                      {/* defer/dismiss overflow */}\n                      <button\n                        onClick={() => app.onToggleMenu(w.id)}"),
("      <div style={s`background:var(--surface);border:1px solid var(--border);border-radius:14px;padding:18px 20px;box-shadow:var(--shadow-sm)`}>",
 "      {/* where it stands: the rate against its target */}\n      <div style={s`background:var(--surface);border:1px solid var(--border);border-radius:14px;padding:18px 20px;box-shadow:var(--shadow-sm)`}>"),
("      <div style={s`background:var(--sunk);border:1px solid var(--border);border-radius:14px;padding:16px 18px`}>\n        <div style={s`font-weight:700",
 "      {/* what moved: the funnel, by motion */}\n      <div style={s`background:var(--sunk);border:1px solid var(--border);border-radius:14px;padding:16px 18px`}>\n        <div style={s`font-weight:700"),
("      <div style={s`background:var(--surface);border:1px solid var(--border);border-top:2px solid var(--neg-dot);border-radius:14px;overflow:hidden`}>",
 "      {/* act: who is stuck, and where */}\n      <div style={s`background:var(--surface);border:1px solid var(--border);border-top:2px solid var(--neg-dot);border-radius:14px;overflow:hidden`}>"),
)

before("components/screens/ReviewThread.tsx",
("export function ReviewThread", """/**
 * Screen 3 — a closed reading of what changed, read outside-in. The analyst
 * voice: every number is a delta against the prior period, where the live
 * surface stated levels.
 */
"""),
("function RevenueReview", """/* ------------------------------------------------------------------ *
 * Revenue — five beats: landed, moved, kept, what's different, footnote
 * ------------------------------------------------------------------ */

"""),
("function ActivationReview", """/* ------------------------------------------------------------------ *
 * Activation — the same four beats, but the funnel re-lensed to deltas
 * ------------------------------------------------------------------ */

"""),
)
inside("components/screens/ReviewThread.tsx",
("      <div style={s`display:flex;align-items:center;gap:12px;margin-bottom:16px`}>",
 "      {/* way-back + breadcrumb (surface is the container behind) */}\n      <div style={s`display:flex;align-items:center;gap:12px;margin-bottom:16px`}>"),
("            {r.isLanded && (", "            {/* 1 landed */}\n            {r.isLanded && ("),
("            {r.isChurn && (",
 '            {/* 2 moved: the net-new bridge, then the worst mover hoisted with\n                its contributors — "and where" is the segment answer */}\n            {r.isChurn && ('),
("            {r.isMove && (",
 "            {/* a mover stated as its own line — kept for recipes that hoist one */}\n            {r.isMove && ("),
("            {r.isKept && (", "            {/* 3 kept */}\n            {r.isKept && ("),
("            {r.isRead && (", "            {/* 4 what's different — stance seam */}\n            {r.isRead && ("),
("            {r.isFootnote && (", "            {/* 5 backlog footnote */}\n            {r.isFootnote && ("),
("      <div style={card(0)}>", "      {/* 1 landed */}\n      <div style={card(0)}>"),
("      <div style={card(1)}>", "      {/* 2 moved — which step, on which track */}\n      <div style={card(1)}>"),
("      <div style={card(2)}>", "      {/* 3 kept — did onboarding quality hold */}\n      <div style={card(2)}>"),
("      <div style={card(3)}>", "      {/* 4 what's different */}\n      <div style={card(3)}>"),
)

# ---------------------------------------------------------------------- layouts
before("app/(app)/layout.tsx",
("export default async function AppLayout", """/**
 * Everything behind sign-in shares the chrome. Middleware already gates these
 * routes; this second check is what makes `user` non-null for the tree below,
 * and covers the case where middleware is bypassed.
 */
"""),
)
inside("app/(app)/layout.tsx",
("  if (!isAllowedEmail(user.email)) {",
 "  /* Same rule as the middleware, repeated because this is the layer that\n     actually renders company data. A Server Component can't clear the session\n     cookie, so we bounce to /login and let the middleware sign them out there. */\n  if (!isAllowedEmail(user.email)) {"),
("  if (DEV_AUTH_BYPASS) {",
 "  /* Auth off for local development — render the app against a stub session\n     rather than a Supabase one. Middleware has already waved the request\n     through, so this is the only other layer that needs to know. */\n  if (DEV_AUTH_BYPASS) {"),
)

before("app/layout.tsx",
("const figtree = Figtree(", "/* The prototype embedded 17 woff2 files by hand; next/font fetches and\n   self-hosts the same two families at build time. */\n"),
)
inside("app/layout.tsx",
("      <body>{children}</body>",
 "      {/* The app store lives on the authed group, not here — it reads the URL\n          (including ?w=), and the auth pages neither use it nor should be\n          forced out of static rendering by it. */}\n      <body>{children}</body>"),
)

inside("middleware.ts",
("  if (DEV_AUTH_BYPASS) return NextResponse.next();",
 "  /* Auth off for local development (next dev + NEXT_PUBLIC_DEV_NO_AUTH=1).\n     Ahead of every other branch, including the cookie refresh: the point is to\n     never touch Supabase at all, so a machine with no project configured still\n     gets the whole app. See lib/auth/devBypass.ts for why this cannot ship. */\n  if (DEV_AUTH_BYPASS) return NextResponse.next();"),
)


def run():
    subprocess.run(["git", "checkout", "--", *CLEAN], check=True)
    print(f"restored {len(CLEAN)} clean path(s) from HEAD")

    warnings = 0
    for path in sorted(set(BEFORE) | set(INSIDE)):
        try:
            src = open(path).read()
        except FileNotFoundError:
            print(f"  ! {path}: missing, skipped")
            warnings += 1
            continue
        original = src
        for anchor, comment in BEFORE.get(path, []):
            if comment.strip() in src:
                continue
            if src.count(anchor) != 1:
                print(f"  ! {path}: anchor not unique/found -> {anchor[:52]!r}")
                warnings += 1
                continue
            src = src.replace(anchor, comment + anchor, 1)
        for find, replace in INSIDE.get(path, []):
            if replace in src:
                continue
            hit = find if src.count(find) == 1 else None
            if hit is None:
                """The stripper leaves a blank line where a comment was, so lines
                that were adjacent no longer are. Retry allowing blank lines
                between them, and rebuild the match from what is actually there."""
                loose = re.compile(r"\n+".join(re.escape(part) for part in find.split("\n")))
                found = loose.findall(src)
                if len(found) == 1:
                    hit = found[0]
            if hit is None:
                print(f"  ! {path}: inline anchor not unique/found -> {find[:52]!r}")
                warnings += 1
                continue
            src = src.replace(hit, replace, 1)
        src = re.sub(r"\n\n\n+", "\n\n", src)
        if src != original:
            open(path, "w").write(src)
            print(f"  patched {path}")

    print("done" if not warnings else f"done with {warnings} warning(s)")
    return 1 if warnings else 0


if __name__ == "__main__":
    sys.exit(run())
