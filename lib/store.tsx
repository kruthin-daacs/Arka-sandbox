"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

import {
  addableBeatsLive,
  buildBeatsFor,
  cadenceFor,
  funnelMetricsFor,
  goalFor,
  graphIdFor,
  planBeatsLive,
  setLive,
  skillForKind,
  windowFor,
} from "./data";
import { deriveWorkflowChrome, isWorkflow } from "./derive";
import { askAtom, cadenceToGrain, summarizeAtom } from "./skill/atoms";
import { runSkillViaApi, type SkillStep } from "./skill/run";
import type { ContextPayload } from "./context/compose";
import type {
  BuiltThread,
  Plan,
  PlanBeat,
  PlanScope,
  RowState,
  PlanKind,
  ThreadKind,
  View,
  Workflow,
} from "./types";

const BUILD_STEP_MS: Record<string, number> = {
  surface: 900,
  review: 780,
  focus: 620,
};


const VIEW_PATH: Record<View, string> = {
  atlas: "/atlas",
  surface: "/surface",
  review: "/threads/review",
  focus: "/threads/focus",
};

function pathToView(pathname: string | null): View {
  if (!pathname) return "atlas";
  if (pathname.startsWith("/threads/review")) return "review";
  if (pathname.startsWith("/threads/focus")) return "focus";
  if (pathname.startsWith("/surface")) return "surface";
  return "atlas";
}


const WF_PARAM = "w";

function href(view: View, wf: Workflow): string {
  const path = VIEW_PATH[view];
  return wf === "revenue" ? path : `${path}?${WF_PARAM}=${wf}`;
}


interface AppState {

  planBeats: PlanBeat[];
  beatPicker: boolean;
  beatPickerAll: boolean;
  firstRunAtlas: boolean;


  firstRun: boolean;
  surfaceGuide: boolean;
  modelView: boolean;
  judgedView: boolean;
  selectedBlock: string | null;

  blockTitle: string | null;
  deepAnswer: string | null;
  promoted: Record<string, string>;
  rows: Record<string, RowState>;
  menuFor: string | null;
  plan: Plan | null;
  focusReturn: "review" | "surface";
  level: string;
  levelMenu: boolean;
  viewsOpen: boolean;
  newPickerOpen: boolean;
  planScope: PlanScope | null;
  scopeMenu: string | null;
  modelCollapsed: boolean;
  dedupDismissed: boolean;
  planTitleOverride: string | null;
  builtThreads: BuiltThread[];
  toast: string | null;
  resolveIdx: number;
  planSettled: boolean;

  reveal: number;
  accountMenu: boolean;


  beatOrder: Record<string, string[]>;
  skillRun: {
    key: string;
    status: "running" | "done" | "error";
    steps: SkillStep[];
    error: string | null;
    hint?: string;
  } | null;

  demoEmpty: boolean;
  demoSteady: boolean;
}

const INITIAL: AppState = {
  planBeats: [],
  beatPicker: false,
  beatPickerAll: false,
  firstRunAtlas: false,
  firstRun: false,
  surfaceGuide: false,
  modelView: false,
  judgedView: false,
  selectedBlock: null,
  blockTitle: null,
  deepAnswer: null,
  promoted: {},
  rows: {},
  menuFor: null,
  plan: null,
  focusReturn: "review",
  level: "",
  levelMenu: false,
  viewsOpen: true,
  newPickerOpen: false,
  planScope: null,
  scopeMenu: null,
  modelCollapsed: false,
  dedupDismissed: false,
  planTitleOverride: null,
  builtThreads: [],
  toast: null,
  resolveIdx: 0,
  planSettled: false,
  reveal: 0,
  accountMenu: false,
  beatOrder: {},
  skillRun: null,
  demoEmpty: false,
  demoSteady: false,
};


const DEFER_TO_ROW_STATE: Record<string, RowState> = {
  snooze: "snoozed",
  dismiss: "dismissed",
  reassign: "done",
};

type Patch = Partial<AppState> | ((s: AppState) => Partial<AppState>);

interface Store extends AppState {
  view: View;
  workflow: Workflow;

  stop: (e: { stopPropagation: () => void }) => void;
  onToggleAccount: (e?: { stopPropagation: () => void }) => void;
  toggleJudged: () => void;

  onOpenNode: (id: string) => void;
  onGotoAtlas: () => void;
  onToggleLevelMenu: () => void;
  onPickLevel: (level: string) => void;

  toggleModel: () => void;
  onDismissGuide: () => void;
  onSelectBlock: (block: string, title?: string) => void;
  onCloseDeepen: () => void;
  onAskChip: (q: string, atomType: string | null) => void;
  onPromote: () => void;
  onRowAct: (id: string) => void;
  onToggleMenu: (id: string) => void;
  onRowDefer: (id: string, kind: string) => void;

  openPlan: (kind: PlanKind, type: string, label: string) => void;
  onOpenSurfacePlan: () => void;
  onInvokeSkill: (skill: string) => void;
  onCommand: () => void;
  onToggleNewPicker: () => void;
  onPickType: (kind: string, label: string) => void;
  onToggleViews: () => void;
  onRunView: (kind: string, wf: Workflow) => void;

  // plan beats (the plan is the build order, so it is reorderable)
  onBeatUp: (i: number) => void;
  onBeatDown: (i: number) => void;
  onBeatRemove: (i: number) => void;
  onToggleBeatPicker: (e?: { stopPropagation: () => void }) => void;
  onShowAllBeats: (e?: { stopPropagation: () => void }) => void;
  onAddBeat: (q: string) => void;

  onDismissToast: () => void;
  onToggleScopeMenu: (chip: string) => void;
  onSetScope: (k: string, v: string) => void;
  onToggleModelCollapse: () => void;
  onDedupOpen: () => void;
  onDedupBuildNew: () => void;
  onCancelPlan: () => void;
  onRunPlan: () => void;
  onOpenReview: () => void;
  onOpenFocus: () => void;
  onBackToLive: () => void;
  onBackToReview: () => void;

  // annotation-strip demo jumps
  demoSelected: () => void;
  demoPromoted: () => void;
  demoAct: () => void;

  onDemoEmpty: () => void;
  onDemoSteady: () => void;
}

const Ctx = createContext<Store | null>(null);

export function useApp(): Store {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useApp must be used inside <AppProvider>");
  return ctx;
}


const ONBOARDED_KEY = "arka.onboarded";

function readOnboarded(): boolean {
  try {
    return window.localStorage.getItem(ONBOARDED_KEY) === "1";
  } catch {

    return true;
  }
}

function writeOnboarded(): void {
  try {
    window.localStorage.setItem(ONBOARDED_KEY, "1");
  } catch {
  }
}

function prefersReducedMotion(): boolean {
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

function inSavedBeatOrder(beats: PlanBeat[], order?: string[]): PlanBeat[] {
  if (!order?.length) return beats;
  const byQuestion = new Map(beats.map((beat) => [beat.q, beat]));
  const ordered = order
    .map((q) => byQuestion.get(q))
    .filter((beat): beat is PlanBeat => Boolean(beat));
  const rest = beats.filter((beat) => !order.includes(beat.q));
  return [...ordered, ...rest];
}

export function AppProvider({
  children,
  payload = null,
}: {
  children: ReactNode;

  payload?: ContextPayload | null;
}) {
  setLive(payload);

  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const committed = pathToView(pathname);

  const wfParam = searchParams?.get(WF_PARAM) ?? null;
  const committedWf: Workflow = isWorkflow(wfParam) ? wfParam : "revenue";

  const [state, setStateRaw] = useState<AppState>(INITIAL);


  const [pending, setPending] = useState<{ view: View; wf: Workflow } | null>(
    null,
  );
  const view = pending?.view ?? committed;
  const workflow: Workflow = pending?.wf ?? committedWf;


  useEffect(() => {
    setPending((p) =>
      p && p.view === committed && p.wf === committedWf ? null : p,
    );
  }, [committed, committedWf]);

  const resIv = useRef<ReturnType<typeof setInterval> | null>(null);
  const revIv = useRef<ReturnType<typeof setInterval> | null>(null);
  const settleT = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastT = useRef<ReturnType<typeof setTimeout> | null>(null);

  const setState = useCallback((patch: Patch) => {
    setStateRaw((s) => ({
      ...s,
      ...(typeof patch === "function" ? patch(s) : patch),
    }));
  }, []);

  useEffect(() => {

    const welcome = new URLSearchParams(window.location.search).get("welcome");
    const first = welcome === "1" || !readOnboarded();
    if (first)
      setStateRaw((s) => ({ ...s, firstRun: true, firstRunAtlas: true }));
  }, []);

  useEffect(
    () => () => {
      if (resIv.current) clearInterval(resIv.current);
      if (revIv.current) clearInterval(revIv.current);
      if (settleT.current) clearTimeout(settleT.current);
      if (toastT.current) clearTimeout(toastT.current);
    },
    [],
  );

  const go = useCallback(
    (v: View, wf: Workflow = workflow) => {
      setPending({ view: v, wf });
      router.push(href(v, wf));
    },
    [router, workflow],
  );


  const startResolve = useCallback(
    (kind: PlanKind, wf: Workflow) => {
      if (settleT.current) clearTimeout(settleT.current);
      if (resIv.current) clearInterval(resIv.current);
      const beats = planBeatsLive(kind, wf);
      if (prefersReducedMotion()) {
        setState({ resolveIdx: beats.length, planSettled: true });
        return;
      }
      resIv.current = setInterval(() => {
        setStateRaw((s) => {
          const next = s.resolveIdx + 1;
          if (next >= beats.length) {
            if (resIv.current) clearInterval(resIv.current);
            settleT.current = setTimeout(
              () => setState({ planSettled: true }),
              480,
            );
            return { ...s, resolveIdx: beats.length };
          }
          return { ...s, resolveIdx: next };
        });
      }, 620);
    },
    [setState],
  );


  const built = useRef<Set<string>>(new Set());


  const startBuild = useCallback(
    (v: View, wf: Workflow, force = false, beatsOverride?: string[]) => {
      if (revIv.current) clearInterval(revIv.current);
      const beats = buildBeatsFor(v, wf, beatsOverride);
      const key = `${v}:${wf}`;
      if (force) built.current.delete(key);

      if (!beats.length) {
        setState({ reveal: 99 });
        return;
      }
      if (prefersReducedMotion() || built.current.has(key)) {
        setState({ reveal: beats.length });
        return;
      }
      setState({ reveal: 0 });
      revIv.current = setInterval(() => {
        setStateRaw((s) => {
          const next = s.reveal + 1;
          if (next >= beats.length) {
            if (revIv.current) clearInterval(revIv.current);
            built.current.add(key);
          }
          return { ...s, reveal: next };
        });
      }, BUILD_STEP_MS[v] ?? 780);
    },
    [setState],
  );


  useEffect(() => {
    startBuild(view, workflow, false, state.beatOrder[`${view}:${workflow}`]);
  }, [view, workflow, state.beatOrder, startBuild]);


  useEffect(() => {
    if (view !== "review" && view !== "focus") return;

    const kind: ThreadKind = view === "focus" ? "focus" : "review";
    const key = `${kind}:${workflow}`;
    const skill = skillForKind(kind, workflow);
    const graphId = graphIdFor(workflow);
    const order = state.beatOrder[key];


    if (!skill || !graphId) {
      setState({
        skillRun: {
          key,
          status: "error",
          steps: [],
          error: !skill
            ? `The service declares no skill for a ${kind} thread, so there is no reading to run. Its cards show the graph's stored figures.`
            : `${workflow} has no finalized context graph, so no skill can be run against it.`,
        },
      });
      return;
    }

    let live = true;
    setState({ skillRun: { key, status: "running", steps: [], error: null } });

    const win = windowFor(workflow);
    void runSkillViaApi({
      skill,
      contextGraphId: graphId,
      ...(win?.fromtime ? { fromtime: win.fromtime } : {}),
      ...(win?.totime ? { totime: win.totime } : {}),
      ...(order?.length ? { order } : {}),
    }).then((result) => {
      if (!live) return;
      setState({
        skillRun: {
          key,
          status: result.error ? "error" : "done",
          steps: result.steps,
          error: result.error,
          ...(result.hint ? { hint: result.hint } : {}),
        },
      });
    });

    return () => {
      live = false;
    };
  }, [view, workflow, state.beatOrder, setState]);

  const openPlan = useCallback(
    (kind: PlanKind, type: string, label: string) => {

      const wf: Workflow = kind === "focus" ? "revenue" : workflow;
      const chrome = deriveWorkflowChrome(wf);
      const scope: PlanScope =
        kind === "focus"
          ? {
              workspace: "Revenue engine",
              period: "this month vs last",
              slice: "segment = SMB",
              forWhom: "you",
            }
          : { workspace: chrome.name, period: chrome.period, forWhom: "you" };
      const key = `${kind}:${wf}`;
      setState({
        plan: { kind, type, label, wf },
        planBeats: inSavedBeatOrder(planBeatsLive(kind, wf), state.beatOrder[key]),
        beatPicker: false,
        beatPickerAll: false,
        planScope: scope,
        dedupDismissed: false,

        modelCollapsed: true,
        scopeMenu: null,
        newPickerOpen: false,
        planTitleOverride: null,
        focusReturn: kind === "focus" ? "surface" : "review",
        resolveIdx: 0,
        planSettled: false,
      });
      startResolve(kind, wf);
    },
    [setState, startResolve, workflow, state.beatOrder],
  );

  const store = useMemo<Store>(() => {
    const runView = (kind: string, wf: Workflow) => {
      const k: View = kind === "focus" ? "focus" : "review";
      setState({ plan: null, newPickerOpen: false, reveal: 0 });
      go(k, wf);
      startBuild(k, wf, true);
    };

    const moveBeat = (i: number, to: number) =>
      setState((s) => {
        if (to < 0 || to >= s.planBeats.length) return {};
        const b = s.planBeats.slice();
        [b[i], b[to]] = [b[to], b[i]];
        return { planBeats: b };
      });

    return {
      ...state,
      view,
      workflow,

      stop: (e) => e.stopPropagation(),
      onToggleAccount: (e) => {
        if (e) e.stopPropagation();
        setState((s) => ({ accountMenu: !s.accountMenu }));
      },
      onOpenNode: (id) => {

        if (!isWorkflow(id)) return;
        const guide = state.firstRunAtlas;
        setState({
          modelView: false,
          firstRunAtlas: false,
          surfaceGuide: guide,
          selectedBlock: null,
          plan: null,
        });
        go("surface", id);
      },
      onGotoAtlas: () => {
        setState({ modelView: false, selectedBlock: null, plan: null });
        go("atlas");
      },
      onToggleLevelMenu: () => setState((s) => ({ levelMenu: !s.levelMenu })),
      onPickLevel: (level) => {
        setState({ level, levelMenu: false });
        setTimeout(() => {
          const el = document.querySelector(`[data-band="${level}"]`);
          if (!el) return;
          const sc = document.getElementById("arka-scroll");
          if (sc && sc.scrollHeight > sc.clientHeight + 2) {
            const d =
              el.getBoundingClientRect().top - sc.getBoundingClientRect().top;
            sc.scrollTo({
              top: Math.max(0, sc.scrollTop + d - 20),
              behavior: "smooth",
            });
          } else {
            const win = document.scrollingElement || document.documentElement;
            const d = el.getBoundingClientRect().top;
            win.scrollTo({
              top: Math.max(0, win.scrollTop + d - 20),
              behavior: "smooth",
            });
          }
        }, 60);
      },

      toggleModel: () =>
        setState((s) => ({ modelView: !s.modelView, judgedView: false })),


      toggleJudged: () =>
        setState((s) => ({ judgedView: !s.judgedView, modelView: false })),
      onDismissGuide: () => setState({ surfaceGuide: false }),
      onSelectBlock: (block, title) =>
        setState({
          selectedBlock: block,
          blockTitle: title ?? null,
          deepAnswer: null,
        }),
      onCloseDeepen: () =>
        setState({ selectedBlock: null, blockTitle: null, deepAnswer: null }),

      onAskChip: (q, atomType) => {
        const win = windowFor(workflow);
        const goal = goalFor(workflow);

        if (!atomType) {
          setState({
            deepAnswer: `“${q}” is declared unanswerable by the service — it has no atom wired up.`,
          });
          return;
        }
        if (!win || !goal) {
          setState({
            deepAnswer: !win
              ? `${workflow} declares no window, so there is no period to compute “${q}” over.`
              : `${workflow} declares no goal metric, so “${q}” has no subject to ask about.`,
          });
          return;
        }


        const stages = atomType === "funnel" ? funnelMetricsFor(workflow) : [];
        if (atomType === "funnel" && stages.length === 0) {
          setState({
            deepAnswer: `“${q}” reads a funnel, and ${workflow} declares none on its context graph.`,
          });
          return;
        }

        setState({ deepAnswer: `Running ${atomType.replace(/_/g, " ")}…` });
        void askAtom({
          insightType: atomType,
          ...(stages.length ? { metrics: stages } : { metric_name: goal.name }),
          timegrain: cadenceToGrain(cadenceFor(workflow)),
          fromtime: win.fromtime,
          totime: win.totime,
        }).then((result) => setState({ deepAnswer: summarizeAtom(result) }));
      },


      onPromote: () => {
        const block = state.selectedBlock;
        const answer = state.deepAnswer;
        setState((s) => ({
          promoted: block ? { ...s.promoted, [block]: answer ?? "" } : s.promoted,
        }));

        const win = windowFor(workflow);
        const goal = goalFor(workflow);
        if (!win || !goal) return;
        void askAtom(
          {
            insightType: "summary",
            metric_name: goal.name,
            timegrain: cadenceToGrain(cadenceFor(workflow)),
            fromtime: win.fromtime,
            totime: win.totime,
          },
          true,
        );
      },
      onRowAct: (id) =>
        setState((s) => ({ rows: { ...s.rows, [id]: "done" }, menuFor: null })),
      onToggleMenu: (id) =>
        setState((s) => ({ menuFor: s.menuFor === id ? null : id })),
      onRowDefer: (id, kind) =>
        setState((s) => ({
          rows: { ...s.rows, [id]: DEFER_TO_ROW_STATE[kind] ?? "done" },
          menuFor: null,
        })),

      openPlan,

      onInvokeSkill: (skill) => {
        openPlan("review", skill, skill);
      },
      onCommand: () => openPlan("review", "Review", "Review"),
      onToggleNewPicker: () =>
        setState((s) => ({ newPickerOpen: !s.newPickerOpen })),
      onPickType: (kind, label) => {
        if (kind) openPlan(kind as ThreadKind, label, label);
      },
      onToggleViews: () => setState((s) => ({ viewsOpen: !s.viewsOpen })),
      onRunView: runView,

      onBeatUp: (i) => moveBeat(i, i - 1),
      onBeatDown: (i) => moveBeat(i, i + 1),
      onBeatRemove: (i) =>
        setState((s) => {
          const b = s.planBeats.slice();
          b.splice(i, 1);
          return { planBeats: b };
        }),
      onToggleBeatPicker: (e) => {
        if (e) e.stopPropagation();

        setState((s) => ({ beatPicker: !s.beatPicker, beatPickerAll: false }));
      },
      onShowAllBeats: (e) => {
        if (e) e.stopPropagation();
        setState({ beatPickerAll: true });
      },
      onAddBeat: (q) =>
        setState((s) => {
          const pick = addableBeatsLive(s.plan?.wf ?? "revenue").find((p) => p.q === q);
          if (!pick) return { beatPicker: false, beatPickerAll: false };
          return {
            planBeats: [...s.planBeats, { ...pick }],
            beatPicker: false,
            beatPickerAll: false,
          };
        }),

      onDismissToast: () => setState({ toast: null }),
      onToggleScopeMenu: (chip) =>
        setState((s) => ({ scopeMenu: s.scopeMenu === chip ? null : chip })),
      onSetScope: (k, v) =>
        setState((s) => ({
          planScope: s.planScope ? { ...s.planScope, [k]: v } : s.planScope,
          scopeMenu: null,
          planTitleOverride: null,
        })),
      onToggleModelCollapse: () =>
        setState((s) => ({ modelCollapsed: !s.modelCollapsed })),

      onDedupOpen: () => {
        setState({ plan: null, selectedBlock: null, reveal: 0 });
        go("review", "revenue");
        startBuild("review", "revenue", true);
      },

      onDedupBuildNew: () => setState({ dedupDismissed: true }),
      onCancelPlan: () =>
        setState({ plan: null, scopeMenu: null, beatPicker: false, beatPickerAll: false }),
      onRunPlan: () => {
        const p = state.plan;
        if (!p) return;


        const order = state.planBeats.map((b) => b.q);


        if (p.kind === "surface") {
          setState((s) => ({
            plan: null,
            scopeMenu: null,
            beatPicker: false,
            beatPickerAll: false,
            beatOrder: { ...s.beatOrder, [`surface:${p.wf}`]: order },
            reveal: 0,
            toast: "Surface reordered",
          }));
          startBuild("surface", p.wf, true, order);
          if (toastT.current) clearTimeout(toastT.current);
          toastT.current = setTimeout(() => setState({ toast: null }), 3200);
          return;
        }

        const chrome = deriveWorkflowChrome(p.wf);
        const title =
          p.kind === "focus"
            ? `${p.label} — SMB`
            : `${chrome.shortName} · ${p.label} — ${chrome.periodNoun}`;
        const item: BuiltThread = {
          title,
          meta: "just built",
          kind: p.kind,
          wf: p.wf,
          built: true,
        };
        writeOnboarded();
        setState((s) => ({
          plan: null,
          selectedBlock: null,
          blockTitle: null,
          scopeMenu: null,
          beatPicker: false,
          beatPickerAll: false,
          reveal: 0,
          surfaceGuide: false,
          firstRun: false,
          builtThreads: [item, ...s.builtThreads],
          beatOrder: { ...s.beatOrder, [`${p.kind}:${p.wf}`]: order },
          toast: `“${title}” added to Your threads`,
        }));
        const builtView: View = p.kind === "review" ? "review" : "focus";
        go(builtView, p.wf);
        startBuild(builtView, p.wf, true, order);
        if (toastT.current) clearTimeout(toastT.current);
        toastT.current = setTimeout(() => setState({ toast: null }), 3200);
      },
      onOpenReview: () => openPlan("review", "Review", "Review"),


      onOpenSurfacePlan: () => openPlan("surface", "Surface", "Surface"),


      onOpenFocus: () => {
        setState({ focusReturn: "review", reveal: 0 });
        go("focus", "revenue");
        startBuild("focus", "revenue", true);
      },
      onBackToLive: () => go("surface"),
      onBackToReview: () =>
        go(state.focusReturn === "surface" ? "surface" : "review"),


      demoSelected: () => {
        setState({ selectedBlock: "goal", deepAnswer: null });
        go("surface", "revenue");
      },
      demoPromoted: () => {
        const a =
          "A promoted answer is pinned to its block. The answer itself comes from " +
          "an atom run against the context graph.";
        setState((s) => ({
          selectedBlock: "goal",
          deepAnswer: a,
          promoted: { ...s.promoted, goal: a },
        }));
        go("surface", "revenue");
      },
      demoAct: () => {
        setState((s) => ({
          selectedBlock: null,
          rows: { ...s.rows, northwind: "done" },
        }));
        go("surface", "revenue");
      },
      onDemoEmpty: () => {
        setState((s) => ({ demoEmpty: !s.demoEmpty, viewsOpen: true }));
        go("surface", "revenue");
      },
      onDemoSteady: () => {
        setState((s) => ({ demoSteady: !s.demoSteady, selectedBlock: null }));
        go("surface", "revenue");
      },
    };
  }, [state, view, workflow, setState, go, openPlan, startBuild]);

  return <Ctx.Provider value={store}>{children}</Ctx.Provider>;
}
