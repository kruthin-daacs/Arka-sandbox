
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


export const IS_COPILOT = true;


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


export function isWorkflow(id: string | null | undefined): id is Workflow {
  return !!id && (RUNNABLE_WORKFLOWS as string[]).includes(id);
}


export function deriveWorkflowChrome(wf: Workflow) {
  const activation = wf === "activation";
  const name = activation ? "Activation" : "Revenue engine";
  const cadence = cadenceFor(wf);
  const win = windowFor(wf);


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

    shortName: activation ? "Activation" : "Revenue",
    crumbTop,
    nowSub: `this ${noun}`,

    nowNoun: `the ${noun}`,


    showModelBtn: true,
    reviewCrumb: `thread · ${crumbTop} › ${name}`,
    reviewTitle: `${activation ? "Activation" : "Revenue"} · ${
      cadence ? metricLabelish(cadence) : ""
    } review`.replace(/\s+/g, " ").trim(),

    reviewSub: periodLabel,
    period: periodLabel,
    periodNoun: win ? win.totime : `this ${noun}`,
  };
}

function metricLabelish(word: string): string {
  return word ? word[0].toUpperCase() + word.slice(1) : word;
}


function blockAt(reveal: number, i: number) {
  return {
    shown: reveal > i,


    anim: "blockIn .55s ease both",
  };
}


export function deriveBuild(view: View, wf: Workflow, reveal: number, confirmed?: string[]) {
  const beats = buildBeatsFor(view, wf, confirmed);
  const done = reveal >= beats.length;
  return {
    steps: beats.length,
    building: !done,
    done,

    current: beats.length ? beats[Math.min(reveal, beats.length - 1)] : "",
    n: Math.min(reveal + 1, beats.length),

    pct: beats.length
      ? `${Math.round((Math.min(reveal, beats.length) / beats.length) * 100)}%`
      : "100%",


    at: (i: number) => blockAt(reveal, i),
  };
}


export function deriveBands(level: string) {
  const liveBands = bandsLive();
  const lv = level || liveBands.find((b) => b.nodes.length > 0)?.cadence || levelsLive()[0] || "";
  return liveBands.map((b) => ({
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


    feedsUp: undefined as string[] | undefined,
    deferred: b.nodes.length === 0,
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


const BRIDGE_BASELINE = 214;
const BRIDGE_BAR_W = 52;
const BRIDGE_XS = [39, 125, 211, 297, 383, 469];
const BRIDGE_VIEW_W = 560;


const BRIDGE_FILL = 0.78;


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


export function deriveSurfaceBridge(wf: Workflow = "revenue") {
  return deriveBridge(bridgeFor(wf));
}


export function deriveReviewBridge(): ReturnType<typeof deriveBridge> {
  return deriveBridge([]);
}


export function deriveSegmentLegend(wf: Workflow = "revenue") {
  return sliceMembersFor(wf)
    .slice(0, SEGMENT_MARK.length)
    .map((label, i) => ({ label, fill: SEGMENT_MARK[i] }));
}

export function movementList(): Movement[] {
  return [];
}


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


export function deriveActReviewFunnel() {

  return mapFunnel([], "delta").map((t) => ({
    ...t,
    steps: t.steps.map((sp) => {
      const d = DELTA_STYLE[sp.deltaKind ?? "held"];
      return { ...sp, deltaFg: d.fg, deltaBg: d.bg, deltaBd: d.bd };
    }),
  }));
}

export function deriveActWorklist() {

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


// Ranking accounts for attention needs per-entity risk signals, which come from
// the ML signals layer — out of scope for now, and the intelligence backend has
// no field to declare them in. Say that plainly rather than letting the panel
// read as a quiet week.
const WORKLIST_UNASSESSABLE =
  "Under development. Ranking accounts for attention needs per-entity risk signals — " +
  "usage drop, seat limit, renewal date — and a value at risk. Those come from the ML " +
  "signals layer, which is not in scope yet, so there is nothing to assess against. " +
  "This will fill in once those signals land. Nothing has been assessed, which is not " +
  "the same as nothing needing attention.";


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


    worklistEmpty: shown.length === 0 && (steady || !WORKLIST_UNASSESSABLE),
    worklistUnassessed:
      shown.length === 0 && !steady ? WORKLIST_UNASSESSABLE : null,
  };
}


export function deriveModelCells(wf: Workflow = "revenue") {
  return modelCellsFor(wf).map((c) => ({ ...c, span: c.span || "auto" }));
}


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

      atomType: q.atomType,

      gated: q.gatedReason !== null,
      reason: q.gatedReason,
      sev: undefined as Severity | undefined,
      dot: q.gatedReason ? "var(--border-3)" : SEV_STYLE.nominal.dot,
      bg: "var(--surface)",
      bd: "var(--border)",
    })),
  };
}


export function deriveReviewRows(reveal: number) {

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


export function deriveFocusRows(reveal: number) {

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


export const churnAccounts: string[] = [];

export function isThreadBuilding(
  view: View,
  reveal: number,
  wf: Workflow = "revenue",
): boolean {

  if (view === "review")
    return (
      reveal <
      (wf === "activation" ? ACT_REVIEW_CARDS : planBeatsLive("review", wf).length)
    );
  if (view === "focus") return reveal < planBeatsLive("focus", wf).length;
  return false;
}


function existingRevenueReview(
  builtThreads: BuiltThread[],
  firstRun: boolean,
): string | null {
  const mine = builtThreads.find(
    (t) => t.kind === "review" && t.wf === "revenue",
  );
  if (mine) return mine.title;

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


  const resolveBeats = (plan ? st.planBeats : [])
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

    typeNoun: plan.kind === "surface" ? "screen order" : "thread type",
    runLabel: plan.kind === "surface" ? "Apply order →" : "Confirm & run →",
    title,


    dedupShow:
      plan.kind === "review" &&
      wf === "revenue" &&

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


export type IconType = "review" | "focus" | "daily";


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

        cursor: sk.runnable ? "pointer" : "default",
        param: sk.name,
      })),
    },
  ];
}


const SURFACE_BLOCKS: Record<Workflow, string[]> = {
  revenue: ["goal", "movement", "worklist"],
  activation: ["goal", "funnel", "comparison", "stuck"],
};


function blockForSurfaceBeat(wf: Workflow, beat: ReturnType<typeof planBeatsLive>[number]) {
  const atom = beat.atom.replace(/ /g, "_");
  const text = `${beat.q} ${beat.reads} ${beat.builds}`.toLowerCase();

  if (atom === "summary" || atom === "delta" || atom === "trend") return "goal";
  if (text.includes("need") || text.includes("worklist") || text.includes("action")) {
    return wf === "activation" ? "stuck" : "worklist";
  }
  if (wf === "activation") {
    if (atom === "funnel_comparison" || text.includes("healthier")) return "comparison";
    if (text.includes("stuck") || text.includes("account") || text.includes("worklist")) {
      return "stuck";
    }
    if (atom === "funnel" || text.includes("funnel")) return "funnel";
    if (atom === "dimension_decomposition" || atom === "contributor") return "stuck";
    if (atom === "metric_decomposition") return "funnel";
  }

  if (
    atom === "dimension_decomposition" ||
    atom === "metric_decomposition" ||
    atom === "contributor"
  ) {
    return "movement";
  }

  return null;
}


export function deriveSurfaceOrder(wf: Workflow, confirmed?: string[]): string[] {
  return deriveSurfaceItems(wf, confirmed)
    .filter((item) => item.kind === "block")
    .map((item) => item.id);
}


export type SurfaceItem =
  | { kind: "block"; id: string }
  | { kind: "beat"; id: string; beat: PlanBeat };


function surfaceBeatId(beat: PlanBeat): string {
  return `beat:${beat.q}`;
}


export function deriveSurfaceItems(wf: Workflow, confirmed?: string[]): SurfaceItem[] {
  const beats = planBeatsLive("surface", wf);
  const beatByQuestion = new Map(
    [...beats, ...addableBeatsLive(wf)].map((beat) => [beat.q, beat]),
  );

  const ordered = confirmed?.length
    ? confirmed.map((q) => beatByQuestion.get(q) ?? { q, reads: "", builds: "", atom: "" })
    : beats;

  const named: string[] = [];
  const items: SurfaceItem[] = [];
  for (const beat of ordered) {
    const block = blockForSurfaceBeat(wf, beat);
    if (block) {
      if (!named.includes(block)) {
        named.push(block);
        items.push({ kind: "block", id: block });
      } else if (confirmed?.length && beat.q) {
        items.push({ kind: "beat", id: surfaceBeatId(beat), beat });
      }
      continue;
    }
    if (confirmed?.length && beat.q) {
      items.push({ kind: "beat", id: surfaceBeatId(beat), beat });
    }
  }

  if (confirmed?.length) return items.length ? items : SURFACE_BLOCKS[wf].map((id) => ({ kind: "block", id }));
  return [
    ...items,
    ...SURFACE_BLOCKS[wf]
      .filter((id) => !named.includes(id))
      .map((id) => ({ kind: "block" as const, id })),
  ];
}
