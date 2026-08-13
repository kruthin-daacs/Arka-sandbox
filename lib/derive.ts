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
  ACT_FUNNEL,
  ACT_GUARDRAILS,
  ACT_REVIEW_FUNNEL,
  ACT_WORKLIST,
  ADDABLE_BEATS,
  BANDS,
  BRIDGE,
  CHURN_ACCOUNTS,
  DEEPEN,
  FOCUS_LINES,
  GUARDRAILS,
  LEVELS,
  MODEL_CELLS,
  MOVEMENTS,
  PERIODS,
  REVIEW_BRIDGE,
  REVIEW_LINES,
  SAVED,
  SEG_COMPOSITION,
  SEV_LABEL,
  THREAD_TYPES,
  WORKLIST,
  buildBeatsFor,
  modelTagsFor,
  resolveBeatsFor,
} from "./data";
import { DELTA_STYLE, MARK, SEGMENT_MARK, SEV_STYLE, TONE } from "./tokens";
import type {
  BridgeStep,
  BuiltThread,
  FunnelTrack,
  Plan,
  PlanBeat,
  PlanScope,
  RowState,
  SavedGroup,
  Severity,
  View,
  Workflow,
} from "./types";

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

/**
 * Which Atlas nodes open onto a live surface. Everything else on the map is
 * drawn and named but not yet walkable.
 */
export const RUNNABLE_WORKFLOWS: Workflow[] = ["revenue", "activation"];

export function isWorkflow(id: string | null | undefined): id is Workflow {
  return !!id && (RUNNABLE_WORKFLOWS as string[]).includes(id);
}

/**
 * The two workflows read at different altitudes and cadences, and that changes
 * the words around every screen — the crumb, the period, the thread title.
 */
export function deriveWorkflowChrome(wf: Workflow) {
  const activation = wf === "activation";
  return {
    isRevenue: !activation,
    isActivation: activation,
    name: activation ? "Activation" : "Revenue engine",

    /** Short form, used where a thread title needs the workflow not the node. */
    shortName: activation ? "Activation" : "Revenue",
    crumbTop: activation ? "Functional" : "Company",
    nowSub: activation ? "this week" : "this month",

    /** Same period, phrased for prose rather than for a label. */
    nowNoun: activation ? "the week" : "the month",

    /** Model view is written up for Revenue only; Activation's is still a stub. */
    showModelBtn: !activation,
    reviewCrumb: activation
      ? "thread · Functional › Activation"
      : "thread · Company › Revenue engine",
    reviewTitle: activation
      ? "Activation · Weekly review"
      : "Revenue · Monthly review",
    reviewSub: activation ? "this week vs last" : "August · compared with July",
    period: activation ? "this week vs last" : "this month vs last",
    periodNoun: activation ? "this week" : "August",
  };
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

export function deriveBands(level: string) {
  return BANDS.map((b) => ({
    ...b,
    standing: b.altitude === level,
    bandBg: b.deferred ? "var(--surface-2)" : "var(--surface)",
    bandBd: b.altitude === level ? "var(--accent-bd)" : "var(--border)",
    bandRule:
      b.altitude === level
        ? "3px solid var(--accent)"
        : "1px solid var(--border)",
    bandShadow: b.altitude === level ? "0 0 0 3px var(--accent-bg)" : "none",
    labelColor: "var(--ink)",
    nodes: (b.nodes || []).map((n) => {
      const real = n.data === "real";
      const deferred = n.data === "deferred";
      const owned = OWNED_NODES.includes(n.id);
      const s = n.severity
        ? SEV_STYLE[n.severity]
        : real || (owned && !deferred)
          ? SEV_STYLE.nominal
          : null;
      return {
        ...n,
        owned,
        openableShown: owned && !!n.openable && !deferred,
        dot: s ? s.dot : "transparent",
        dotBorder: s
          ? "none"
          : deferred
            ? "2px dashed var(--border-3)"
            : "2px solid var(--border-3)",
        dotHalo: s ? `0 0 0 4px ${s.bg}, var(--shadow-sm)` : "none",
        border:
          owned && n.severity === "watchful"
            ? "var(--caution-bd)"
            : owned && n.severity === "critical"
              ? "var(--neg-bd)"
              : "var(--border)",
        cardBg: deferred || !owned ? "var(--surface-2)" : "var(--surface)",
        shadow: owned && !deferred ? "var(--shadow-md)" : "var(--shadow-sm)",
        nameFg: deferred || !owned ? "var(--ink-2)" : "var(--ink)",
        goalFg: "var(--ink-2)",
        pending: !real && !deferred,
        family: n.family || "",
      };
    }),
  }));
}

export function deriveLevels(level: string) {
  return LEVELS.map((n) => ({
    name: n,
    dot: n === level ? "var(--pos-dot)" : "transparent",
    bg: n === level ? "var(--fill)" : "transparent",
    fg: "var(--ink)",
    weight: n === level ? "600" : "500",
  }));
}

/* ---------- surface ---------- */

export function deriveGuardrails() {
  return GUARDRAILS.map((g) => {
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

/** The live surface's bridge: this period's opening -> movers -> closing. */
export function deriveSurfaceBridge() {
  return deriveBridge(BRIDGE);
}

/**
 * The review's bridge reads one level up: not the movers themselves but how
 * *net-new* changed, so the bars are deltas against the prior period.
 */
export function deriveReviewBridge() {
  return deriveBridge(REVIEW_BRIDGE);
}

/**
 * Each mover's segment composition. The stacked bar answers "who did this
 * move?" — and over-indexing against the 40% share of book is the finding.
 */
export function deriveSegComposition() {
  return SEG_COMPOSITION.map((s) => ({
    ...s,
    parts: [
      { w: `${s.smb}%`, fill: SEGMENT_MARK[0] },
      { w: `${s.mid}%`, fill: SEGMENT_MARK[1] },
      { w: `${s.ent}%`, fill: SEGMENT_MARK[2] },
    ],
    sub: `SMB ${s.smb}% · Mid ${s.mid}% · Ent ${s.ent}%`,
  }));
}

export const SEGMENT_LEGEND = [
  { label: "SMB", fill: SEGMENT_MARK[0] },
  { label: "Mid-market", fill: SEGMENT_MARK[1] },
  { label: "Enterprise", fill: SEGMENT_MARK[2] },
];

/** Kept for the record: the movers as a flat list, which no screen draws now. */
export function movementList() {
  return MOVEMENTS;
}

/* ---------- activation workflow ---------- */

export function deriveActGuardrails() {
  return ACT_GUARDRAILS.map((g) => {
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

export function deriveActFunnel() {
  return mapFunnel(ACT_FUNNEL, "level");
}

export function deriveActReviewFunnel() {
  return mapFunnel(ACT_REVIEW_FUNNEL, "delta").map((t) => ({
    ...t,
    steps: t.steps.map((sp) => {
      const d = DELTA_STYLE[sp.deltaKind ?? "held"];
      return { ...sp, deltaFg: d.fg, deltaBg: d.bg, deltaBd: d.bd };
    }),
  }));
}

export function deriveActWorklist() {
  return ACT_WORKLIST.map((w) => {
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
 * `steady` is the resting state: nothing needs attention this period, so the
 * worklist reads as an empty state rather than an empty list.
 */
export function deriveWorklist(
  rows: Record<string, RowState>,
  menuFor: string | null,
  steady = false,
) {
  const list = WORKLIST.slice();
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
    worklistEmpty: shown.length === 0,
  };
}

export function deriveModelCells() {
  return MODEL_CELLS.map((c) => ({ ...c, span: c.span || "auto" }));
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
  "Nothing is written up for this block yet — its questions arrive with its recipe. " +
  "Ask about the goal or the churn line to see what a written block does.";

const DEEPEN_BLURB =
  "A chip is a pre-written question — answers are scoped to this block and disappear when you close.";

export function deriveDeepen(
  selectedBlock: string | null,
  fallbackTitle: string | null = null,
) {
  const block = selectedBlock ? DEEPEN[selectedBlock] : undefined;
  return {
    title: block ? block.title : (fallbackTitle ?? "This block"),
    written: !!block,
    blurb: block ? DEEPEN_BLURB : UNWRITTEN_BLURB,
    chips: (block ? block.chips : []).map((c) => ({
      ...c,
      dot: c.sev ? SEV_STYLE[c.sev].dot : "var(--border-3)",
      bg: "var(--surface)",
      bd: "var(--border)",
    })),
  };
}

/* ---------- review thread ---------- */

export function deriveReviewRows(reveal: number) {
  return REVIEW_LINES.map((r, i) => {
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

export function deriveFocusRows(reveal: number) {
  return FOCUS_LINES.map((f, i) => {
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

export const churnAccounts = CHURN_ACCOUNTS;

/** A thread is still assembling while its rows have not all revealed. */
export function isThreadBuilding(
  view: View,
  reveal: number,
  wf: Workflow = "revenue",
): boolean {
  if (view === "review")
    return (
      reveal < (wf === "activation" ? ACT_REVIEW_CARDS : REVIEW_LINES.length)
    );
  if (view === "focus") return reveal < FOCUS_LINES.length;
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
  if (firstRun) return null;
  for (const g of SAVED) {
    const hit = g.items.find(
      (i) => i.kind === "review" && /review/i.test(i.title),
    );
    if (hit) return hit.title;
  }
  return null;
}

export function derivePlan(st: {
  plan: Plan | null;
  planBeats: PlanBeat[];
  beatPicker: boolean;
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

  const resolveBeats = (plan ? resolveBeatsFor(plan.kind, wf) : []).map(
    (b, i) => {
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

  const tags = modelTagsFor(wf);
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

  const addablePool = (ADDABLE_BEATS[wf] ?? []).filter(
    (p) => !st.planBeats.some((b) => b.q === p.q),
  );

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
    addablePool,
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
      title: "",
      dedupShow: false,
      dedupTitle: "",
      scopeChips: [] as ScopeChip[],
    };
  }

  const periodWord = (sc.period || "this month vs last").split(" vs")[0];
  const subject = wf === "activation" ? "activation" : "revenue";
  const title =
    st.planTitleOverride ||
    (plan.kind === "focus"
      ? `How SMB is doing — its share of the book ${periodWord}, what moved, what it keeps`
      : `How ${subject} did ${periodWord} — where we landed, what moved, what we kept, what’s different`);

  const chipBase: Array<{ k: string; v: string; label?: string }> =
    plan.kind === "focus"
      ? [
          { k: "workspace", v: sc.workspace ?? "", label: "workflow" },
          { k: "segment", v: "SMB" },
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
      opts: c.k === "period" ? PERIODS : [],
      cursor: menu ? "pointer" : "default",
    };
  });

  return {
    ...base,
    typePill: plan.type || plan.label || "Review",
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
      sc.period === "this month vs last" &&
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

  const seeded: SavedGroup[] = newUser
    ? SAVED.map((g) => ({ ...g, items: [] }))
    : SAVED;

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

export function deriveThreadTypes() {
  return THREAD_TYPES.map((g) => ({
    ...g,
    items: g.items.map((i) => ({
      ...i,
      cursor: i.parked ? "not-allowed" : "pointer",
    })),
  }));
}
