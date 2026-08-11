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
  BANDS,
  CHURN_ACCOUNTS,
  DEEPEN,
  FOCUS_LINES,
  FORWHOM,
  GUARDRAILS,
  LEVELS,
  MODEL_CELLS,
  MODEL_TAGS,
  MOVEMENTS,
  PERIODS,
  PLAN_Q,
  RESOLVE,
  REVIEW_LINES,
  SAVED,
  SEV_LABEL,
  THREAD_TYPES,
  WORKLIST,
} from "./data";
import { CONFIDENCE, MARK, SEV_STYLE, TONE } from "./tokens";
import type {
  BuiltThread,
  Plan,
  PlanScope,
  RowState,
  Severity,
  ThreadKind,
  View,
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
    bandRule: b.altitude === level ? "3px solid var(--accent)" : "1px solid var(--border)",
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
        dotBorder: s ? "none" : deferred ? "2px dashed var(--border-3)" : "2px solid var(--border-3)",
        dotHalo: s ? `0 0 0 4px ${s.bg}, var(--shadow-sm)` : "none",
        border:
          owned && n.severity === "watchful"
            ? "var(--caution-bd)"
            : owned && n.severity === "critical"
              ? "var(--neg-bd)"
              : "var(--border)",
        cardBg: deferred || !owned ? "var(--surface-2)" : "var(--surface)",
        shadow:
          owned && !deferred
            ? "var(--shadow-md)"
            : "var(--shadow-sm)",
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

export function deriveMovements() {
  return MOVEMENTS.map((m) => ({
    ...m,
    fg: m.sign === "pos" ? "var(--pos)" : m.k === "Churn" ? "var(--neg)" : "var(--caution)",
    tick: m.sign === "pos" ? "var(--pos-dot)" : m.k === "Churn" ? "var(--neg-dot)" : "var(--caution-dot)",
  }));
}

const SEV_RANK: Record<Severity, number> = { critical: 0, watchful: 1, nominal: 2 };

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

export function deriveDeepen(selectedBlock: string | null) {
  const block = selectedBlock ? DEEPEN[selectedBlock] : undefined;
  return {
    title: block ? block.title : "",
    chips: (block ? block.chips : []).map((c) => ({
      ...c,
      dot: c.sev ? SEV_STYLE[c.sev].dot : "var(--border-3)",
      bg: "var(--surface)",
      bd: "var(--border)",
    })),
  };
}

/* ---------- review thread ---------- */

export function deriveReviewRows(threadReveal: number) {
  return REVIEW_LINES.map((r, i) => {
    const churn = r.kind === "churn";
    const read = r.kind === "read";
    const foot = r.kind === "footnote";
    const tone = TONE[(r.tone ?? "neutral") as keyof typeof TONE] ?? TONE.neutral;
    return {
      ...r,
      op: threadReveal > i ? 1 : 0,
      tf: threadReveal > i ? "none" : "translateY(10px)",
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

export function deriveFocusRows(threadReveal: number) {
  return FOCUS_LINES.map((f, i) => {
    const churn = f.kind === "churn";
    const read = f.kind === "read";
    const foot = f.kind === "footnote";
    const tone = TONE[(f.tone ?? "neutral") as keyof typeof TONE] ?? TONE.neutral;
    return {
      ...f,
      op: threadReveal > i ? 1 : 0,
      tf: threadReveal > i ? "none" : "translateY(10px)",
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
export function isThreadBuilding(view: View, threadReveal: number): boolean {
  if (view === "review") return threadReveal < REVIEW_LINES.length;
  if (view === "focus") return threadReveal < FOCUS_LINES.length;
  return false;
}

/* ---------- build-plan overlay ---------- */

export function derivePlan(st: {
  plan: Plan | null;
  planScope: PlanScope | null;
  planTitleOverride: string | null;
  dedupDismissed: boolean;
  scopeMenu: string | null;
  resolveIdx: number;
  planSettled: boolean;
  modelCollapsed: boolean;
}) {
  const plan = st.plan;
  const sc = st.planScope ?? ({} as Partial<PlanScope>);

  const resolveBeats = (plan ? RESOLVE[plan.kind] || [] : []).map((b, i) => {
    const done = i < st.resolveIdx;
    const active = i === st.resolveIdx;
    return {
      t: b.t,
      r: b.r,
      dotBg: done ? "var(--pos)" : active ? "var(--accent)" : "var(--surface)",
      dotBd: done ? "var(--pos)" : active ? "var(--accent)" : "var(--border-3)",
      dotMark: done ? "✓" : "",
      dotPulse: active ? "vPulse 1s ease-in-out infinite" : "none",
      titleFg: done || active ? "var(--ink)" : "var(--ink-2)",
      titleWt: active ? "700" : "600",
      recipeFg: "var(--ink-2)",
      showRecipe: done || active,
      rowOp: done || active ? 1 : 0.5,
    };
  });

  const modelGroups = [
    { lab: "metrics", tags: MODEL_TAGS.metrics },
    { lab: "ways to slice", tags: MODEL_TAGS.slices },
    { lab: "things", tags: MODEL_TAGS.things },
  ].map((g) => ({
    ...g,
    tags: g.tags.map((t) => ({
      ...t,
      bg: t.used ? "var(--accent-bg)" : "var(--surface)",
      bd: t.used ? "var(--accent-bd)" : "var(--border)",
      fg: t.used ? "var(--ink)" : "var(--ink-2)",
    })),
  }));

  const base = {
    open: !!plan,
    resolving: !!plan && !st.planSettled,
    settled: !!plan && st.planSettled,
    headline:
      !!plan && !st.planSettled
        ? "Putting together how I’d answer that…"
        : "Here’s how I’d answer that — edit before I build.",
    resolveBeats,
    modelGroups,
    modelExpanded: !st.modelCollapsed,
    modelToggleLabel: st.modelCollapsed ? "expand ▾" : "collapse ▴",
  };

  if (!plan) {
    return {
      ...base,
      typePill: "",
      title: "",
      questions: [] as ReturnType<typeof mapQuestions>,
      dedupShow: false,
      scopeChips: [] as ScopeChip[],
    };
  }

  const periodWord = (sc.period || "this month vs last").split(" vs")[0];
  const title =
    st.planTitleOverride ||
    (plan.kind === "focus"
      ? `How SMB is doing — its share of the book ${periodWord}, what moved, what it keeps`
      : `How revenue did ${periodWord} — where we landed, what moved, what we kept, what’s different`);

  const chipBase: Array<{ k: string; v: string; label?: string }> =
    plan.kind === "focus"
      ? [
          { k: "workspace", v: sc.workspace ?? "", label: "workflow" },
          { k: "segment", v: "SMB" },
          { k: "period", v: sc.period ?? "" },
          { k: "forWhom", v: sc.forWhom ?? "", label: "for" },
        ]
      : [
          { k: "workspace", v: sc.workspace ?? "", label: "workflow" },
          { k: "period", v: sc.period ?? "" },
          { k: "forWhom", v: sc.forWhom ?? "", label: "for" },
        ];

  const scopeChips: ScopeChip[] = chipBase.map((c) => {
    const menu = c.k === "period" || c.k === "forWhom";
    return {
      ...c,
      label: c.label || c.k,
      menu,
      open: st.scopeMenu === c.k,
      opts: c.k === "period" ? PERIODS : c.k === "forWhom" ? FORWHOM : [],
      cursor: menu ? "pointer" : "default",
    };
  });

  return {
    ...base,
    typePill: plan.type || plan.label || "Review",
    title,
    questions: mapQuestions(plan.kind),
    dedupShow:
      plan.kind === "review" &&
      sc.period === "this month vs last" &&
      !st.dedupDismissed,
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

function mapQuestions(kind: ThreadKind) {
  return (PLAN_Q[kind] || PLAN_Q.review).map((q) => {
    const cc = CONFIDENCE[q.confKind] ?? CONFIDENCE.can;
    const tc =
      ({ do: "var(--caution)", out: "var(--ink-2)" } as Record<string, string>)[q.tierClass ?? ""] ||
      "var(--pos)";
    return {
      ...q,
      confFg: cc.fg,
      confBg: cc.bg,
      confBd: cc.bd,
      tierFg: tc,
      isOutside: q.confKind === "out",
    };
  });
}

/* ---------- rail + saved threads ---------- */

export type IconType = "review" | "focus" | "daily";

/**
 * Threads are "empty" when the demo toggle forces it, or when there genuinely
 * are none saved — both land on the same empty state.
 */
export function deriveSavedGroups(builtThreads: BuiltThread[], demoEmpty = false) {
  const builtItems = builtThreads.map((v, i) => ({
    title: v.title,
    meta: v.meta,
    kind: v.kind,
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

  const groups = SAVED.map((g, gi) => ({
    ...g,
    items: [
      ...(gi === 0 ? builtItems : []),
      ...g.items.map((v) => ({
        title: v.title,
        meta: v.meta,
        kind: v.kind,
        cur: false,
        fresh: !!v.fresh,
        bd: v.updated ? "var(--accent-bd)" : "var(--border-2)",
        shadow: "none",
        metaFg: v.fresh ? "var(--pos)" : v.updated ? "var(--accent)" : "var(--ink-2)",
        updated: !!v.updated,
        iconType: (v.type || (v.kind === "focus" ? "focus" : "review")) as IconType,
      })),
    ],
  }));

  const threadsEmpty = demoEmpty || !groups.some((g) => g.items.length > 0);
  return { groups: threadsEmpty ? [] : groups, threadsEmpty };
}

export function deriveThreadTypes() {
  return THREAD_TYPES.map((g) => ({
    ...g,
    items: g.items.map((i) => ({ ...i, cursor: i.parked ? "not-allowed" : "pointer" })),
  }));
}
