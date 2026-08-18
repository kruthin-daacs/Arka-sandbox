/**
 * Ported from the prototype's `renderVals()`. That function flattened
 * everything into one ~288-key props bag; here it is split into focused,
 * typed selectors that each screen calls for just what it renders.
 *
 * The colour arithmetic is reproduced exactly — this is presentation logic that
 * belongs in code, not in the JSON (which is why the mock files hold labels and
 * numbers and these functions decide how they look).
 */
import {
  SEV_LABEL,
  addableBeatsLive,
  bandsLive,
  bridgeFor,
  buildBeatsFor,
  cadenceFor,
  deepenLive,
  funnelFor,
  guardrailsFor,
  levelsLive,
  modelCellsFor,
  modelTagsForLive,
  periodsFor,
  planBeatsLive,
  skillsLive,
  sliceMembersFor,
  windowFor,
} from "./data";
import { DELTA_STYLE, MARK, SEGMENT_MARK, SEV_STYLE, TONE } from "./tokens";
import type {
  ActWorklistItem,
  BridgeStep,
  BuiltThread,
  FocusLine,
  Movement,
  FunnelTrack,
  ReviewLine,
  WorklistItem,
  Plan,
  PlanBeat,
  PlanScope,
  RowState,
  SavedGroup,
  Severity,
  View,
  Workflow,
} from "./types";
import { RUNNABLE_WORKFLOWS } from "./types";

/**
 * The prototype shipped a "stance" seam (copilot vs neutral scorecard) with the
 * copilot branch hard-wired on; the scorecard branch was never reachable. Kept
 * as a named constant so the seam stays visible.
 */
export const IS_COPILOT = true;

/* ---------- meta annotation strip ---------- */

const VIEW_LABELS: Record<View, string> = {
  atlas: "Atlas",
  surface: "Operating Surface",
  review: "Review thread",
  focus: "Focus thread",
};

export function deriveMeta(
  view: View,
  st: {
    plan: Plan | null;
    deepAnswer: string | null;
    promoted: Record<string, string>;
    selectedBlock: string | null;
    rows: Record<string, RowState>;
  },
) {
  let metaState = "default";
  if (view === "review" || view === "focus") metaState = "thread-open";
  else if (view === "surface") {
    if (st.plan) metaState = "selected → thread-open";
    else if (st.deepAnswer && st.selectedBlock && st.promoted[st.selectedBlock])
      metaState = "promoted";
    else if (st.selectedBlock) metaState = "selected";
    else if (Object.keys(st.rows).length) metaState = "act";
    else metaState = "default · watch";
  }
  return { metaView: VIEW_LABELS[view] ?? "", metaState };
}

/* ---------- workflow ---------- */

export function isWorkflow(id: string | null | undefined): id is Workflow {
  return !!id && (RUNNABLE_WORKFLOWS as string[]).includes(id);
}

/**
 * The two workflows read at different altitudes and cadences, and that changes
 * the words around every screen — the crumb, the period, the thread title.
 */
/**
 * The words around a screen that change with the workflow.
 *
 * The period wording is read off the graph's own window rather than written
 * down. It used to say "August · compared with July" for Revenue — a specific
 * claim about which months were on screen, made by a constant, while the graph
 * this app actually reads was finalized for June 2025. A hardcoded period is
 * the same class of fiction as a hardcoded figure, so it goes the same way.
 *
 * Altitude is the graph's cadence. The prototype's "Company" and "Functional"
 * were two of four hand-drawn altitudes; the model has no altitude concept and
 * bands Atlas by cadence, so the crumb says the same thing Atlas does.
 */
export function deriveWorkflowChrome(wf: Workflow) {
  const activation = wf === "activation";
  const name = activation ? "Activation" : "Revenue engine";
  const cadence = cadenceFor(wf);
  const win = windowFor(wf);

  /* "weekly" -> "this week". A cadence is an adjective in the model and a noun
     phrase on screen; anything the map does not name falls back to "period". */
  const noun =
    cadence === "daily"
      ? "day"
      : cadence === "weekly"
        ? "week"
        : cadence === "monthly"
          ? "month"
          : cadence === "yearly" || cadence === "annual"
            ? "year"
            : "period";

  const crumbTop = cadence ? metricLabelish(cadence) : "Unmodelled";
  const periodLabel = win ? `${win.fromtime} → ${win.totime}` : "no window declared";

  return {
    isRevenue: !activation,
    isActivation: activation,
    name,

    /** Short form, used where a thread title needs the workflow not the node. */
    shortName: activation ? "Activation" : "Revenue",
    crumbTop,
    nowSub: `this ${noun}`,

    /** Same period, phrased for prose rather than for a label. */
    nowNoun: `the ${noun}`,

    /* The Model view is read straight off the context graph now, so it answers
       for both workflows — it used to be written up for Revenue only. */
    showModelBtn: true,
    reviewCrumb: `thread · ${crumbTop} › ${name}`,
    reviewTitle: `${activation ? "Activation" : "Revenue"} · ${
      cadence ? metricLabelish(cadence) : ""
    } review`.replace(/\s+/g, " ").trim(),

    /** What period the figures cover, as the graph states it. */
    reviewSub: periodLabel,
    period: periodLabel,
    periodNoun: win ? win.totime : `this ${noun}`,
  };
}

/** "weekly" -> "Weekly". Local to the chrome; not a metric name. */
function metricLabelish(word: string): string {
  return word ? word[0].toUpperCase() + word.slice(1) : word;
}

/* ---------- the build ---------- */

/** Geometry for the i-th block of a build: present, and how it arrived. */
function blockAt(reveal: number, i: number) {
  return {
    shown: reveal > i,

    /* Slow on the way in, matched to the step pace — a block should look
       placed rather than flicked on. */
    anim: "blockIn .55s ease both",
  };
}

/**
 * A screen assembling itself.
 *
 * Every surface and every thread is *built* — Arka reads a model, reconciles
 * movements, sorts a worklist — and the screen says so while it happens: a
 * working line naming the step in flight, and blocks that land one at a time in
 * the order they were made. `at(i)` is the geometry for the i-th block.
 */
export function deriveBuild(view: View, wf: Workflow, reveal: number) {
  const beats = buildBeatsFor(view, wf);
  const done = reveal >= beats.length;
  return {
    steps: beats.length,
    building: !done,
    done,

    /** The step in flight, or the last one once there is nothing left to do. */
    current: beats.length ? beats[Math.min(reveal, beats.length - 1)] : "",
    n: Math.min(reveal + 1, beats.length),

    /** Progress as a width, so the working line can carry a meter. */
    pct: beats.length
      ? `${Math.round((Math.min(reveal, beats.length) / beats.length) * 100)}%`
      : "100%",

    /**
     * A block that hasn't been built yet isn't there at all — it does not hold
     * its own space. The screen grows as it is assembled, which is the whole
     * difference between watching something being made and watching a
     * half-loaded page.
     */
    at: (i: number) => blockAt(reveal, i),
  };
}

/* ---------- atlas ---------- */

const OWNED_NODES = [
  "revenue",
  "cost-burn",
  "acquisition",
  "activation",
  "retention",
  "expansion",
  "monetisation",
];

/**
 * Atlas, from the decision scopes the workspace actually models.
 *
 * A node is a context graph. `owned` used to be a hardcoded list of seven node
 * ids; it is now simply whether the scope is one of the two Arka can walk,
 * which the payload already decided. Severity is absent because the model
 * declares no threshold for a space as a whole — the dot says "modelled" or
 * "not walkable", not "healthy", which is the honest thing a map can claim.
 */
export function deriveBands(level: string) {
  /* The standing altitude defaults to the first band the map actually has.
     It used to default to the literal "Company", which was one of the four
     hand-drawn altitudes; the real bands are whatever cadences the workspace's
     decisions declare, so there is nothing to hardcode it to. */
  const lv = level || levelsLive()[0] || "";
  return bandsLive().map((b) => ({
    altitude: b.cadence,
    subtitle: `${b.nodes.length} ${b.nodes.length === 1 ? "decision" : "decisions"}`,
    owner: "",
    cadence: b.cadence,
    standing: b.cadence === lv,
    bandBg: "var(--surface)",
    bandBd: b.cadence === lv ? "var(--accent-bd)" : "var(--border)",
    bandRule:
      b.cadence === lv ? "3px solid var(--accent)" : "1px solid var(--border)",
    bandShadow: b.cadence === lv ? "0 0 0 3px var(--accent-bg)" : "none",
    labelColor: "var(--ink)",

    /* The prototype drew "this band feeds the one above" connectors and marked
       whole bands deferred. Neither is in the model: context graphs are
       independent decisions and the service declares no relationship between
       them, so the connectors are not drawn rather than being invented. */
    feedsUp: undefined as string[] | undefined,
    deferred: false,
    nodes: b.nodes.map((n) => ({
      id: n.workflow ?? n.id,
      name: n.name,
      goal: n.goalValue ? `${n.goal} = ${n.goalValue}` : n.goal,
      owner: n.owner,
      family: "",
      openable: n.openable,
      owned: n.openable,
      openableShown: n.openable,
      dot: n.openable ? SEV_STYLE.nominal.dot : "transparent",
      dotBorder: n.openable ? "none" : "2px solid var(--border-3)",
      dotHalo: n.openable ? `0 0 0 4px ${SEV_STYLE.nominal.bg}, var(--shadow-sm)` : "none",
      border: "var(--border)",
      cardBg: n.openable ? "var(--surface)" : "var(--surface-2)",
      shadow: n.openable ? "var(--shadow-md)" : "var(--shadow-sm)",
      nameFg: n.openable ? "var(--ink)" : "var(--ink-2)",
      goalFg: "var(--ink-2)",
      pending: !n.openable,
      severity: null as Severity | null,
      data: "real" as const,
      slices: n.slices,
    })),
  }));
}

export function deriveLevels(level: string) {
  const levels = levelsLive();
  const lv = level || levels[0] || "";
  return levels.map((n) => ({
    name: n,
    dot: n === lv ? "var(--pos-dot)" : "transparent",
    bg: n === lv ? "var(--fill)" : "transparent",
    fg: "var(--ink)",
    weight: n === lv ? "600" : "500",
  }));
}

/* ---------- surface ---------- */

export function deriveGuardrails(wf: Workflow = "revenue") {
  return guardrailsFor(wf).map((g) => {
    const s = SEV_STYLE[g.sev];
    return {
      ...g,
      dot: s.dot,
      bg: g.sev === "nominal" ? "var(--surface-2)" : s.bg,
      bd: g.sev === "nominal" ? "var(--border-2)" : s.bd,
      valFg: g.sev === "nominal" ? "var(--ink)" : s.fg,
    };
  });
}

/* ---------- movement bridge ---------- */

/**
 * Geometry for a movement bridge: an opening balance, the movers that changed
 * it, and the closing balance. Each mover's bar is *floated* — it starts where
 * the running total stood — so the picture reconciles rather than just ranks.
 *
 * Laid out in the prototype's 560x242 design space and emitted as percentages,
 * so the chart scales with its column while bar widths stay fixed.
 */
const BRIDGE_BASELINE = 214;
const BRIDGE_BAR_W = 52;
const BRIDGE_XS = [39, 125, 211, 297, 383, 469];
const BRIDGE_VIEW_W = 560;

/**
 * How tall the tallest balance should be drawn, as a fraction of the baseline.
 * The remainder is headroom for the value label that sits above each bar.
 */
const BRIDGE_FILL = 0.78;

/**
 * px per unit, computed from the running balance rather than stored.
 *
 * This used to be a number in the JSON, tuned by hand to fit an MRR of 4.98.
 * Real MRR is 826,009, which at that scale would draw a bar 27 million pixels
 * tall. A scale is a property of the data, so it is derived from the data.
 */
function bridgeScale(seq: BridgeStep[]): number {
  let cum = 0;
  let max = 0;
  for (const b of seq) {
    if (b.kind === "full") cum = b.val;
    else if (b.kind === "pos") cum += b.val;
    else if (b.kind === "neg") cum -= b.val;
    max = Math.max(max, cum);
  }
  return max > 0 ? (BRIDGE_BASELINE * BRIDGE_FILL) / max : 1;
}

/** `scale` is px per unit — the caller tunes it so the tallest bar fits. */
export function deriveBridge(
  seq: BridgeStep[],
  scale: number = bridgeScale(seq),
) {
  const pct = (x: number) => `${Math.round((x / BRIDGE_VIEW_W) * 1000) / 10}%`;
  const round = (n: number) => Math.round(n * 10) / 10;

  let cum = 0;
  const bars = [];
  const conns = [];

  for (let i = 0; i < seq.length; i++) {
    const b = seq[i];
    let top: number;
    let h: number;
    let fill: string;
    let vfill: string;

    if (b.kind === "full") {
      top = BRIDGE_BASELINE - b.val * scale;
      h = b.val * scale;
      fill = MARK.base;
      vfill = "var(--ink)";
      cum = b.val;
    } else if (b.kind === "pos") {
      const to = cum + b.val;
      top = BRIDGE_BASELINE - to * scale;
      h = b.val * scale;
      fill = "var(--pos-dot)";
      vfill = "var(--pos)";
      cum = to;
    } else if (b.kind === "neg") {
      top = BRIDGE_BASELINE - cum * scale;
      h = b.val * scale;
      fill = "var(--neg-dot)";
      vfill = "var(--neg)";
      cum = cum - b.val;
    } else {
      /* A mover that didn't move still gets a mark, drawn as a rule on the
         running total — "flat" is an answer, not an absence. */
      top = BRIDGE_BASELINE - cum * scale - 1.5;
      h = 3;
      fill = MARK.flat;
      vfill = "var(--ink-2)";
    }

    bars.push({
      name: b.name,
      val: b.label,
      leftPct: pct(BRIDGE_XS[i]),
      top: round(top),
      h: round(h),
      fill,
      vfill,
      valTop: round(top - 19),
    });

    if (i < seq.length - 1) {
      conns.push({
        leftPct: pct(BRIDGE_XS[i] + BRIDGE_BAR_W),
        widthPct: pct(BRIDGE_XS[i + 1] - (BRIDGE_XS[i] + BRIDGE_BAR_W)),
        top: round(BRIDGE_BASELINE - cum * scale),
      });
    }
  }

  return { bars, conns };
}

/**
 * The live surface's bridge: this period's opening -> movers -> closing.
 *
 * Empty for a space whose drivers are not movers of its goal — see
 * `adaptBridge`. The Surface renders nothing rather than an empty frame.
 */
export function deriveSurfaceBridge(wf: Workflow = "revenue") {
  return deriveBridge(bridgeFor(wf));
}

/**
 * The review's bridge reads one level up: not the movers themselves but how
 * *net-new* changed, so the bars are deltas against the prior period.
 *
 * That needs two periods, and a context graph carries exactly one — the window
 * it was finalized for. Answering it means a `delta` atom against the
 * warehouse, so it is empty until a skill run can reach ClickHouse.
 */
export function deriveReviewBridge(): ReturnType<typeof deriveBridge> {
  return deriveBridge([]);
}

/**
 * The legend beside a composition bar.
 *
 * Its entries used to be SMB / Mid-market / Enterprise — the members of one
 * dimension of one workspace, written into the app. They are whatever the
 * graph's primary slice actually contains, and there are only three fills, so
 * the legend shows the first three members and nothing when the composition
 * itself is empty.
 */
export function deriveSegmentLegend(wf: Workflow = "revenue") {
  return sliceMembersFor(wf)
    .slice(0, SEGMENT_MARK.length)
    .map((label, i) => ({ label, fill: SEGMENT_MARK[i] }));
}

/** The movers as a flat list, which no screen draws now. */
export function movementList(): Movement[] {
  return [];
}

/* ---------- activation workflow ---------- */

export function deriveActGuardrails(wf: Workflow = "activation") {
  return guardrailsFor(wf).map((g) => {
    const s = SEV_STYLE[g.sev];
    return {
      ...g,
      dot: g.neutral ? "var(--ink-3)" : s.dot,
      bg: g.sev === "nominal" ? "var(--surface-2)" : s.bg,
      bd: g.sev === "nominal" ? "var(--border-2)" : s.bd,
      valFg: g.neutral
        ? "var(--ink-2)"
        : g.sev === "nominal"
          ? "var(--ink)"
          : s.fg,
    };
  });
}

/**
 * A funnel track, by motion. `lens` decides what the worst step is marked as:
 * on the live surface it is the biggest leak ("worst"), in the review it is the
 * step that changed ("moved") — same bar, different question.
 */
function mapFunnel(tracks: FunnelTrack[], lens: "level" | "delta") {
  return tracks.map((t) => ({
    ...t,
    metaFg: t.metaTone === "held" ? "var(--pos)" : "var(--ink-2)",
    steps: t.steps.map((sp) => ({
      ...sp,
      barBg: sp.worst ? "var(--neg-dot)" : "var(--accent)",
      barW: `${sp.w}%`,
      convFg: sp.convWorst ? "var(--neg)" : "var(--ink-3)",
      convWt: sp.convWorst ? "600" : "500",
      convMark: sp.convWorst
        ? lens === "delta"
          ? " ◀ moved"
          : " ◀ worst"
        : "",
      drop: sp.drop || "",
    })),
  }));
}

export function deriveActFunnel(wf: Workflow = "activation") {
  return mapFunnel(funnelFor(wf), "level");
}

/**
 * The same funnel re-lensed to deltas — the analyst voice reads change, not
 * level.
 *
 * A context graph carries one window, so a delta needs a second period from the
 * warehouse. Empty until a skill run can reach it.
 */
export function deriveActReviewFunnel() {
  /* A context graph carries one window, so a delta lens needs a second period
     from the warehouse. */
  return mapFunnel([], "delta").map((t) => ({
    ...t,
    steps: t.steps.map((sp) => {
      const d = DELTA_STYLE[sp.deltaKind ?? "held"];
      return { ...sp, deltaFg: d.fg, deltaBg: d.bg, deltaBd: d.bd };
    }),
  }));
}

export function deriveActWorklist() {
  /* The funnel atom's `stalled` reading — which entities reached stage N but
     not N+1. A per-entity query the graph's stored aggregates cannot answer. */
  const stuck: ActWorklistItem[] = [];
  return stuck.map((w) => {
    const s = SEV_STYLE[w.sev];
    return {
      ...w,
      dot: s.dot,
      sevFg: s.fg,
      sevBg: s.bg,
      sevLabel: SEV_LABEL[w.sev].label,
    };
  });
}

/** The Activation review is four cards, revealed in order rather than eight rows. */
export const ACT_REVIEW_CARDS = 4;

export function deriveActReviewReveal(reveal: number) {
  return Array.from({ length: ACT_REVIEW_CARDS }, (_, i) => ({
    ...blockAt(reveal, i),
  }));
}

const SEV_RANK: Record<Severity, number> = {
  critical: 0,
  watchful: 1,
  nominal: 2,
};

/**
 * Why the worklist is empty — and it is always empty today.
 *
 * The act slot is built from per-entity risk signals (`usage_drop`, `seat_limit`,
 * `renewal_soon`) and a `value_at_risk` per entity. The warehouse has entities
 * and none of those signals, and the mirror exposes no entity route at all, so
 * `list` below is structurally empty rather than emptied by a query — see the
 * same gap documented in lib/facts/revenue.ts.
 *
 * This distinction is the whole point of the constant. The surface used to render
 * "Nothing needs you today. You're all caught up." off `list.length === 0`,
 * which is the app asserting a fact about the business it had never checked —
 * and asserting it on the one slot a reader would act on. "We looked and found
 * nothing" and "we cannot look" are different sentences and only one of them is
 * true.
 *
 * When signals are modelled, set this to null and the assessed empty state is
 * the correct one again.
 */
const WORKLIST_UNASSESSABLE =
  "This workspace models no per-entity risk signals — no usage drop, seat limit or " +
  "renewal date, and no value at risk — so nothing has been assessed. This is not " +
  "the same as nothing needing attention.";

/**
 * `steady` is the resting state: nothing needs attention this period, so the
 * worklist reads as an empty state rather than an empty list.
 */
export function deriveWorklist(
  rows: Record<string, RowState>,
  menuFor: string | null,
  steady = false,
) {
  const list: WorklistItem[] = [];
  if (IS_COPILOT) list.sort((a, b) => SEV_RANK[a.sev] - SEV_RANK[b.sev]);
  else list.sort((a, b) => a.name.localeCompare(b.name));

  const worklist = list.map((w) => {
    const s = SEV_STYLE[w.sev];
    const rowState = rows[w.id];
    const done = rowState === "done";
    const dismissed = rowState === "dismissed" || rowState === "snoozed";
    const emphasize = IS_COPILOT && w.sev === "critical" && !done && !dismissed;
    return {
      ...w,
      dot: s.dot,
      sevFg: s.fg,
      sevBg: s.bg,
      sevLabel: SEV_LABEL[w.sev].label,
      actionable: !done && !dismissed,
      done,

      /**
       * The prototype gated the result line on `done` alone, so the
       * 'Snoozed 3 days' / 'Dismissed' branches of doneLabel below could never
       * render. Any resolved row shows its outcome.
       */
      resolved: done || dismissed,
      doneLabel:
        rowState === "snoozed"
          ? "Snoozed 3 days"
          : rowState === "dismissed"
            ? "Dismissed"
            : w.done,
      menuOpen: menuFor === w.id,
      rowBg: emphasize ? "var(--neg-wash)" : "var(--surface)",
      rowOpacity: dismissed ? 0.55 : 1,
      rowAnim: done || dismissed ? "flash 1.2s ease both" : "none",
    };
  });

  const shown = steady ? [] : worklist;
  return {
    worklist: shown,
    openCount: steady ? 0 : worklist.filter((w) => w.actionable).length,
    hasWork: shown.length > 0,

    /* Split in two, because an empty list has two very different causes. The
       `steady` demo state IS an assessed calm — that is what the button is for —
       so it keeps the reassuring empty state; the default does not. */
    worklistEmpty: shown.length === 0 && (steady || !WORKLIST_UNASSESSABLE),
    worklistUnassessed:
      shown.length === 0 && !steady ? WORKLIST_UNASSESSABLE : null,
  };
}

/**
 * The Model view: the decision exactly as the context graph states it.
 *
 * Every cell is read off the graph, which is why this now answers for both
 * workflows rather than being written up for Revenue only.
 */
export function deriveModelCells(wf: Workflow = "revenue") {
  return modelCellsFor(wf).map((c) => ({ ...c, span: c.span || "auto" }));
}

/* ---------- deepening panel ---------- */

/**
 * Every block is selectable, and only two of them — the goal and the churn
 * line — have written-up questions so far. Rather than refuse to open, a block
 * without a recipe opens and says so: the panel is honest about being empty
 * instead of pretending the question set is the whole of what can be asked.
 *
 * These blurbs are the seam where authored (or generated) recipes land. When a
 * block gets its own DEEPEN entry it stops using this path entirely.
 */
const UNWRITTEN_BLURB =
  "No deepening questions are available — they come from the skills the service declares, " +
  "and none could be read.";

const DEEPEN_BLURB =
  "A chip is a pre-written question — answers are scoped to this block and disappear when you close.";

export function deriveDeepen(
  selectedBlock: string | null,
  fallbackTitle: string | null = null,
) {
  const questions = deepenLive();
  return {
    title: fallbackTitle ?? selectedBlock ?? "This block",
    written: questions.length > 0,
    blurb: questions.length ? DEEPEN_BLURB : UNWRITTEN_BLURB,
    chips: questions.map((q) => ({
      q: q.q,
      /* The raw insight_type, so clicking the chip can actually run the atom.
         The `atom` field beside it is the spaced-out display form and resolves
         to nothing. */
      atomType: q.atomType,
      /* A question the service declares unanswerable is still offered, gated,
         carrying its own reason — a known gap beats an invisible one. */
      gated: q.gatedReason !== null,
      reason: q.gatedReason,
      sev: undefined as Severity | undefined,
      dot: q.gatedReason ? "var(--border-3)" : SEV_STYLE.nominal.dot,
      bg: "var(--surface)",
      bd: "var(--border)",
    })),
  };
}

/* ---------- review thread ---------- */

/**
 * A review thread's numbered lines.
 *
 * A review is a skill run — six steps, each a warehouse query — so these rows
 * are the one part of the app that genuinely cannot come from the graph's
 * stored figures. `run_skill` answers them the moment ClickHouse is reachable;
 * until then the thread renders its frame and its empty state.
 */
export function deriveReviewRows(reveal: number) {
  /* A review is a skill run — six steps, each a warehouse query — so these
     rows are the one part of the app that cannot come from the graph's stored
     figures. `run_skill` answers them the moment ClickHouse is reachable. */
  const lines: ReviewLine[] = [];
  return lines.map((r, i) => {
    const churn = r.kind === "churn";
    const read = r.kind === "read";
    const foot = r.kind === "footnote";
    const tone =
      TONE[(r.tone ?? "neutral") as keyof typeof TONE] ?? TONE.neutral;
    return {
      ...r,
      ...blockAt(reveal, i),
      isLanded: r.kind === "landed",
      isChurn: churn,
      isMove: r.kind === "move",
      isKept: r.kind === "kept",
      isRead: read,
      isFootnote: foot,
      bg: foot ? "var(--sunk)" : "var(--surface)",
      bd: "var(--border)",
      leftRule: churn ? "3px solid var(--neg-dot)" : "1px solid var(--border)",
      pad: foot ? "12px 16px" : "16px 18px",
      labelSize: foot ? "13px" : "14px",
      labelFg: foot ? "var(--ink-2)" : "var(--ink)",
      numBg: read ? "var(--accent-bg)" : "var(--ink)",
      numFg: read ? "var(--accent-deep)" : "var(--surface)",
      tag: r.tag || "",
      valFg: tone,
      deltaFg: tone,
    };
  });
}

/* ---------- focus thread ---------- */

/**
 * A focus thread's rows — one slice's share of the whole book.
 *
 * Same reason as the review rows: this is a `contributor` / `dimension_
 * decomposition` read over a dimension, which is a warehouse query.
 */
export function deriveFocusRows(reveal: number) {
  /* Same reason as the review rows: a focus thread is a `contributor` /
     `dimension_decomposition` read over a slice, which is a warehouse query. */
  const lines: FocusLine[] = [];
  return lines.map((f, i) => {
    const churn = f.kind === "churn";
    const read = f.kind === "read";
    const foot = f.kind === "footnote";
    const tone =
      TONE[(f.tone ?? "neutral") as keyof typeof TONE] ?? TONE.neutral;
    return {
      ...f,
      ...blockAt(reveal, i),
      isShare: f.kind === "share",
      isChurn: churn,
      isKept: f.kind === "kept",
      isRead: read,
      isFootnote: foot,
      bg: foot ? "var(--sunk)" : "var(--surface)",
      leftRule: churn ? "3px solid var(--neg-dot)" : "1px solid var(--border)",
      pad: foot ? "12px 16px" : "16px 18px",
      labelSize: foot ? "13px" : "14px",
      labelFg: foot ? "var(--ink-2)" : "var(--ink)",
      numBg: read ? "var(--accent-bg)" : "var(--ink)",
      numFg: read ? "var(--accent-deep)" : "var(--surface)",
      tag: f.tag || "",
      share: f.share || "",
      shareFg: f.shareFg ? MARK[f.shareFg] : "var(--ink)",
      fill: f.fill ? MARK[f.fill] : MARK.accent,
      note: f.note || "",
      valFg: tone,
    };
  });
}

/**
 * The accounts behind the churn line. A `ranking` read over accounts, so it
 * needs the warehouse.
 */
export const churnAccounts: string[] = [];

/** A thread is still assembling while its rows have not all revealed. */
export function isThreadBuilding(
  view: View,
  reveal: number,
  wf: Workflow = "revenue",
): boolean {
  /* A thread's length is its recipe's length — the number of beats the skill
     declares — rather than a fixture's row count. */
  if (view === "review")
    return (
      reveal <
      (wf === "activation" ? ACT_REVIEW_CARDS : planBeatsLive("review", wf).length)
    );
  if (view === "focus") return reveal < planBeatsLive("focus", wf).length;
  return false;
}

/* ---------- build-plan overlay ---------- */

/**
 * A Revenue review this account already holds, if it holds one — built threads
 * first (yours beats the seeded example), then the library, which a first-run
 * account hasn't been given yet.
 */
function existingRevenueReview(
  builtThreads: BuiltThread[],
  firstRun: boolean,
): string | null {
  const mine = builtThreads.find(
    (t) => t.kind === "review" && t.wf === "revenue",
  );
  if (mine) return mine.title;
  /* Nothing else can hold one: there is no thread-persistence backend, so the
     only reviews that exist are the ones built in this session. `firstRun`
     stays in the signature because the caller's meaning is unchanged. */
  void firstRun;
  return null;
}

export function derivePlan(st: {
  plan: Plan | null;
  planBeats: PlanBeat[];
  beatPicker: boolean;
  beatPickerAll: boolean;
  planScope: PlanScope | null;
  planTitleOverride: string | null;
  dedupDismissed: boolean;
  scopeMenu: string | null;
  resolveIdx: number;
  planSettled: boolean;
  modelCollapsed: boolean;
  builtThreads: BuiltThread[];
  firstRun: boolean;
}) {
  const plan = st.plan;
  const sc = st.planScope ?? ({} as Partial<PlanScope>);
  const wf: Workflow = plan?.wf ?? "revenue";

  /* The narration Arka speaks while it resolves a plan. Each beat names a
     step of the recipe it is about to run, so it is read off the recipe rather
     than written separately — in the prototype these were two lists and could
     disagree about what the plan does. */
  const resolveBeats = (plan ? planBeatsLive(plan.kind, wf) : [])
    .map((b) => ({ t: b.q, r: b.builds }))
    .map((b, i) => {
      const done = i < st.resolveIdx;
      const active = i === st.resolveIdx;
      return {
        t: b.t,
        r: b.r,
        dotBg: done
          ? "var(--pos)"
          : active
            ? "var(--accent)"
            : "var(--surface)",
        dotBd: done
          ? "var(--pos)"
          : active
            ? "var(--accent)"
            : "var(--border-3)",
        dotMark: done ? "✓" : "",
        dotPulse: active ? "vPulse 1s ease-in-out infinite" : "none",
        titleFg: done || active ? "var(--ink)" : "var(--ink-2)",
        titleWt: active ? "700" : "600",
        recipeFg: "var(--ink-2)",
        showRecipe: done || active,
        rowOp: done || active ? 1 : 0.5,
      };
    },
  );

  const tags = modelTagsForLive(wf);
  const modelGroups = [
    { lab: "metrics", tags: tags.metrics },
    { lab: "ways to slice", tags: tags.slices },
    { lab: "things", tags: tags.things },
  ].map((g) => ({
    ...g,
    tags: g.tags.map((t) => ({
      ...t,
      bg: t.used ? "var(--accent-bg)" : "var(--surface)",
      bd: t.used ? "var(--accent-bd)" : "var(--border)",
      fg: t.used ? "var(--ink)" : "var(--ink-2)",
    })),
  }));

  /* The plan IS the build order, so beats are numbered by position and the
     arrows move them. Bounds live here, not in the click handlers. */
  const beatRows = st.planBeats.map((b, i) => ({
    ...b,
    n: String(i + 1),
    i,
    isFirst: i === 0,
    isLast: i === st.planBeats.length - 1,
    canRemove: st.planBeats.length > 1,
    upFg: i === 0 ? "var(--border-3)" : "var(--ink-2)",
    downFg: i === st.planBeats.length - 1 ? "var(--border-3)" : "var(--ink-2)",
  }));

  /* `＋ add a beat` offers what this workflow's graph can actually feed, minus
     whatever the plan already carries.
     
     SHOWN FIVE AT A TIME. The afforded list runs to a dozen or more, which reads
     as a catalogue to browse rather than a decision to make. The rest stay one
     click away rather than being cut: a beat the service can run and the picker
     refuses to name is a capability that has quietly disappeared, and the count
     is stated so the hiding is visible. */
  const addablePool = addableBeatsLive(wf).filter(
    (p) => !st.planBeats.some((b) => b.q === p.q),
  );
  const ADDABLE_SHOWN = 5;
  const addableShown = st.beatPickerAll ? addablePool : addablePool.slice(0, ADDABLE_SHOWN);
  const addableHidden = addablePool.length - addableShown.length;

  const base = {
    open: !!plan,
    resolving: !!plan && !st.planSettled,
    settled: !!plan && st.planSettled,
    headline:
      !!plan && !st.planSettled
        ? "Putting the plan together…"
        : "The plan — reorder, add, or run.",
    resolveBeats,
    beatRows,
    addablePool: addableShown,
    addableHidden,
    addableMoreLabel: `▾ ${addableHidden} more this workflow can run`,
    hasAddable: addablePool.length > 0,
    beatPicker: st.beatPicker && addablePool.length > 0,
    modelGroups,
    modelScopeLabel: `What this works with — your ${wf === "activation" ? "Activation" : "Revenue"} model`,
    modelExpanded: !st.modelCollapsed,
    modelToggleLabel: st.modelCollapsed ? "expand ▾" : "collapse ▴",
  };

  if (!plan) {
    return {
      ...base,
      typePill: "",
      typeNoun: "thread type",
      runLabel: "Confirm & run →",
      title: "",
      dedupShow: false,
      dedupTitle: "",
      scopeChips: [] as ScopeChip[],
    };
  }

  const periodWord = (sc.period || "this period").split(" vs")[0];
  const subject = wf === "activation" ? "activation" : "revenue";
  const title =
    st.planTitleOverride ||
    (plan.kind === "focus"
      ? `How ${sliceMembersFor(wf)[0] ?? "this slice"} is doing — its share of the book ${periodWord}, what moved, what it keeps`
      : plan.kind === "surface"
        /* A surface is the standing state, not a closed reading of a period, so it
           cannot borrow the review's "where we landed, what moved" line — that
           describes a thread. It says what the blocks are and that order is what
           this plan changes. */
        ? `What ${subject} shows right now — the level, what is moving it, what needs you. The order here is the order on screen.`
        : `How ${subject} did ${periodWord} — where we landed, what moved, what we kept, what’s different`);

  const chipBase: Array<{ k: string; v: string; label?: string }> =
    plan.kind === "focus"
      ? [
          { k: "workspace", v: sc.workspace ?? "", label: "workflow" },
          { k: "segment", v: sliceMembersFor(wf)[0] ?? "" },
          { k: "period", v: sc.period ?? "" },
        ]
      : [
          { k: "workspace", v: sc.workspace ?? "", label: "workflow" },
          { k: "period", v: sc.period ?? "" },
        ];

  /* No "for" chip. A thread is built by you, for you — every one of them, which
     made the chip a constant dressed as a choice. Audience belongs to sharing,
     not to scope. */
  const scopeChips: ScopeChip[] = chipBase.map((c) => {
    const menu = c.k === "period";
    return {
      ...c,
      label: c.label || c.k,
      menu,
      open: st.scopeMenu === c.k,
      opts: c.k === "period" ? periodsFor(wf) : [],
      cursor: menu ? "pointer" : "default",
    };
  });

  return {
    ...base,
    typePill: plan.type || plan.label || "Review",
    /* "thread type" is wrong for a surface: it is a screen, not something built
       and saved in the rail. */
    typeNoun: plan.kind === "surface" ? "screen order" : "thread type",
    runLabel: plan.kind === "surface" ? "Apply order →" : "Confirm & run →",
    title,

    /**
     * A Monthly review of Revenue already exists in Your threads, so building a
     * second one silently would leave two near-identical threads side by side.
     * The banner offers the one you have before it offers a duplicate.
     */
    /**
     * ...and it has to actually exist. The banner names a thread you already
     * have, so it reads the same list the sidebar draws — otherwise a brand new
     * account, whose sidebar correctly says "No threads yet", would be told it
     * already has a monthly review.
     */
    dedupShow:
      plan.kind === "review" &&
      wf === "revenue" &&
      /* This used to also require the period to equal the literal
         "this month vs last". The period is the graph's own window now, so
         that comparison could never match and the banner never showed. */
      !st.dedupDismissed &&
      !!existingRevenueReview(st.builtThreads, st.firstRun),
    dedupTitle: existingRevenueReview(st.builtThreads, st.firstRun) ?? "",
    scopeChips,
  };
}

export interface ScopeChip {
  k: string;
  v: string;
  label: string;
  menu: boolean;
  open: boolean;
  opts: string[];
  cursor: string;
}

/* ---------- rail + saved threads ---------- */

export type IconType = "review" | "focus" | "daily";

/**
 * Threads are "empty" when the demo toggle forces it, or when there genuinely
 * are none saved — both land on the same empty state.
 *
 * `newUser` is the third way in: the seeded example threads are somebody else's
 * work, and handing them to a first-time account makes it look like the account
 * has a history. A new user's sidebar holds exactly what they have built, which
 * to begin with is nothing.
 */
export function deriveSavedGroups(
  builtThreads: BuiltThread[],
  demoEmpty = false,
  newUser = false,
) {
  const builtItems = builtThreads.map((v, i) => ({
    title: v.title,
    meta: v.meta,
    kind: v.kind,
    wf: v.wf,
    cur: i === 0,
    fresh: true,
    updated: false,
    bd: i === 0 ? "var(--accent)" : "var(--border-2)",
    shadow: i === 0 ? "0 0 0 1px var(--accent-bd)" : "none",
    metaFg: "var(--pos)",
    iconType: (v.kind === "focus"
      ? "focus"
      : /daily|weekly/i.test(v.title)
        ? "daily"
        : "review") as IconType,
  }));

  /* There is no thread-persistence backend, so the only saved threads are the
     ones built in this session. The prototype seeded this list with sample
     threads; a seeded thread is a claim that someone ran a report, which is
     exactly the kind of fiction this sandbox removed. `newUser` still empties
     it, since a new account has not built anything either. */
  const seeded: SavedGroup[] = newUser
    ? []
    : [{ ws: "This workspace", here: true, items: [] }];

  const groups = seeded.map((g, gi) => ({
    ...g,
    items: [
      ...(gi === 0 ? builtItems : []),
      ...g.items.map((v) => ({
        title: v.title,
        meta: v.meta,
        kind: v.kind,
        wf: v.wf ?? ("revenue" as Workflow),
        cur: false,
        fresh: !!v.fresh,
        bd: v.updated ? "var(--accent-bd)" : "var(--border-2)",
        shadow: "none",
        metaFg: v.fresh
          ? "var(--pos)"
          : v.updated
            ? "var(--accent)"
            : "var(--ink-2)",
        updated: !!v.updated,
        iconType: (v.type ||
          (v.kind === "focus" ? "focus" : "review")) as IconType,
      })),
    ],
  }));

  const threadsEmpty = demoEmpty || !groups.some((g) => g.items.length > 0);
  return { groups: threadsEmpty ? [] : groups, threadsEmpty };
}

/**
 * The new-thread picker, from the skills the service declares.
 *
 * The prototype listed nine thread types across three axes, most of them
 * parked. The real list is what the service can actually run: a skill per
 * entry, with `runnable` set only where Arka can open it as a thread.
 */
export function deriveThreadTypes() {
  const skills = skillsLive();
  if (!skills.length) return [];
  return [
    {
      group: "Skills",
      items: skills.map((sk) => ({
        label: sk.name,
        kind: (sk.runnable ?? "") as "review" | "focus" | "",
        sub: sk.axis,
        parked: !sk.runnable,
        /* A parked entry is shown but not selectable — the service declares it,
           Arka just cannot open it as a thread yet. */
        cursor: sk.runnable ? "pointer" : "default",
        param: sk.name,
      })),
    },
  ];
}

/* ---------- the surface's block order ---------- */

/**
 * Which block of the operating surface answers which atom.
 *
 * This is the one mapping in the app between a skill's vocabulary and a
 * component, and it belongs here rather than in the JSON or the skill file: it
 * is presentation — "a decomposition is drawn by the movement block" — not a
 * claim about the business.
 *
 * The surface's blocks are NOT rebuilt as beat cards. The movement bridge, the
 * composition bars and the guardrail chips are designed components reading the
 * graph's stored figures, and a skill step cannot even express what the bridge
 * draws (`_build_payload` on the service carries one metric per step, so
 * metric_decomposition is unwritable in a skill file). So the skill supplies the
 * ORDER and the questions; the blocks supply the rendering, and keep working
 * whatever the run returns.
 */
const ATOM_TO_BLOCK: Record<string, string> = {
  summary: "goal",
  delta: "goal",
  trend: "goal",
  dimension_decomposition: "movement",
  metric_decomposition: "movement",
  contributor: "movement",
};

/** Every orderable block of the revenue surface, in the order it was written. */
const SURFACE_BLOCKS = ["goal", "movement"];

/**
 * The surface's blocks, in the order its skill declares — or the order a plan
 * was last confirmed in.
 *
 * A block the skill never names keeps its written position at the end rather
 * than disappearing: the skill decides sequence, not what the screen contains.
 * Reordering `operate-revenue.yaml` therefore reorders this screen with no
 * deploy, which is the same loop editing any other skill file already gives.
 */
export function deriveSurfaceOrder(wf: Workflow, confirmed?: string[]): string[] {
  const beats = planBeatsLive("surface", wf);

  /* A confirmed plan wins over the file, matched on question text the same way
     a thread's cards are — see inPlanOrder in lib/review.ts. */
  const ordered = confirmed?.length
    ? [...beats].sort((a, b) => {
        const rank = (q: string) => {
          const i = confirmed.indexOf(q);
          return i === -1 ? confirmed.length : i;
        };
        return rank(a.q) - rank(b.q);
      })
    : beats;

  const named: string[] = [];
  for (const beat of ordered) {
    /* `atom` arrives spaced by adaptPlanBeats — "dimension decomposition". */
    const block = ATOM_TO_BLOCK[beat.atom.replace(/ /g, "_")];
    if (block && !named.includes(block)) named.push(block);
  }

  return [...named, ...SURFACE_BLOCKS.filter((b) => !named.includes(b))];
}
