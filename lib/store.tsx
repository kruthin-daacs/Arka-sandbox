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

/* ------------------------------------------------------------------ *
 * view <-> route
 *
 * In the prototype `view` was one more field in a 28-field state bag. Here it
 * is the URL, which is what makes back/forward and deep links work.
 * ------------------------------------------------------------------ */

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

/**
 * Which workflow a screen is reading rides along on the URL as `?w=`, for the
 * same reason `view` became a route: a surface for Activation and a surface for
 * Revenue are two different places, and both should survive a refresh, a
 * back button and a pasted link. Revenue is the default, so its URLs stay clean.
 */
const WF_PARAM = "w";

function href(view: View, wf: Workflow): string {
  const path = VIEW_PATH[view];
  return wf === "revenue" ? path : `${path}?${WF_PARAM}=${wf}`;
}

/* ------------------------------------------------------------------ *
 * state
 * ------------------------------------------------------------------ */

interface AppState {
  /** The plan being composed, and its beats — the beats are edited, so they
      live beside the plan rather than being re-derived from the recipe. */
  planBeats: PlanBeat[];
  beatPicker: boolean;
  /** True once "N more" is clicked — the picker shows five until then. */
  beatPickerAll: boolean;
  firstRunAtlas: boolean;

  /**
   * Nobody has built anything here yet. Distinct from `firstRunAtlas`, which is
   * one banner on one screen: this is the whole account being new, and it is
   * what keeps the seeded example threads out of a first-time sidebar. It ends
   * the moment the first thread is built.
   */
  firstRun: boolean;
  surfaceGuide: boolean;
  modelView: boolean;
  selectedBlock: string | null;

  /** What the deepening panel calls the selected block. */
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
  /**
   * How many steps of the current screen have been built. Every screen — both
   * surfaces and both threads — assembles itself against this one counter,
   * because you are only ever looking at one of them.
   */
  reveal: number;
  accountMenu: boolean;
  assistantOpen: boolean;

  /**
   * The live skill run behind the thread on screen.
   *
   * A thread used to be pure animation: `startBuild` counted a `setInterval` over
   * beat labels and nothing was ever executed, so every "what does it mean" was
   * an empty state. This holds the actual run — the reveal still paces how the
   * cards appear, but the READING comes from here.
   *
   * `key` is `kind:workflow`, so a run is not re-fetched when the same thread is
   * revisited and a stale run cannot be shown against the wrong workflow.
   */
  /**
   * The beat order a plan was confirmed in, keyed `kind:workflow`.
   *
   * Kept beside the run rather than on the BuiltThread because the render needs
   * it whether the thread was just built or re-opened from the rail, and a thread
   * reached by URL has no plan behind it at all — an absent key is that case, and
   * the recipe's own order is the right answer for it.
   */
  beatOrder: Record<string, string[]>;
  skillRun: {
    key: string;
    status: "running" | "done" | "error";
    steps: SkillStep[];
    /** Why the run produced nothing — a failure, or no skill declared. */
    error: string | null;
    /** The service's own guidance for the failure, when it offers any. */
    hint?: string;
  } | null;

  /* Demo toggles for the two resting states, driven from the annotation strip. */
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
  assistantOpen: false,
  beatOrder: {},
  skillRun: null,
  demoEmpty: false,
  demoSteady: false,
};

/**
 * Bug fix carried over from the prototype: it stored the raw menu kind
 * ('snooze' / 'dismiss') but every read compared against 'snoozed' /
 * 'dismissed', so Snooze and Dismiss silently did nothing there — only
 * Reassign worked. The state comment documented the intended values, so we
 * map to those. Reassign still resolves the row outright.
 */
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
  onToggleAssistant: () => void;

  onOpenNode: (id: string) => void;
  onGotoAtlas: () => void;
  onToggleLevelMenu: () => void;
  onPickLevel: (level: string) => void;

  toggleModel: () => void;
  onDismissGuide: () => void;
  onSelectBlock: (block: string, title?: string) => void;
  onCloseDeepen: () => void;
  /** `atomType` is the chip's raw insight_type; null when the service gates it. */
  onAskChip: (q: string, atomType: string | null) => void;
  onPromote: () => void;
  onRowAct: (id: string) => void;
  onToggleMenu: (id: string) => void;
  onRowDefer: (id: string, kind: string) => void;

  openPlan: (kind: PlanKind, type: string, label: string) => void;
  /** Open the plan that orders the operating surface. */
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
  /** Reveal the beats the five-at-a-time cap is holding back. */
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

  /* Handlers are prefixed because `demoEmpty`/`demoSteady` are state fields. */
  onDemoEmpty: () => void;
  onDemoSteady: () => void;
}

const Ctx = createContext<Store | null>(null);

export function useApp(): Store {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useApp must be used inside <AppProvider>");
  return ctx;
}

/**
 * Whether this browser has ever finished the first-run walk (atlas → a surface
 * → a first thread). Kept in localStorage rather than in the session, because
 * "have I been here before" outlives a reload and there is no server-side
 * profile to hang it on yet.
 */
const ONBOARDED_KEY = "arka.onboarded";

function readOnboarded(): boolean {
  try {
    return window.localStorage.getItem(ONBOARDED_KEY) === "1";
  } catch {
    /* Private mode, or storage disabled: treat as onboarded rather than
       replaying the walk on every single load. */
    return true;
  }
}

function writeOnboarded(): void {
  try {
    window.localStorage.setItem(ONBOARDED_KEY, "1");
  } catch {
    /* nothing to do — the walk just repeats next time */
  }
}

function prefersReducedMotion(): boolean {
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

export function AppProvider({
  children,
  payload = null,
}: {
  children: ReactNode;
  /**
   * What the intelligence layer answered, fetched once by the server layout.
   *
   * Applied in the render body rather than in an effect, and deliberately so:
   * an effect would run only after hydration, so the server would render the
   * recorded fixtures, the client would then swap in live figures, and React
   * would report a hydration mismatch on every screen that shows a number.
   * Setting it here means both renders read the same values. See the note on
   * `setLive` in lib/data.ts for why module state is the right home for
   * this while Arka is single-tenant.
   */
  payload?: ContextPayload | null;
}) {
  setLive(payload);

  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const committed = pathToView(pathname);
  const wfParam = searchParams.get(WF_PARAM);
  const committedWf: Workflow = isWorkflow(wfParam) ? wfParam : "revenue";

  const [state, setStateRaw] = useState<AppState>(INITIAL);

  /**
   * Where we are going, before the router has got there.
   *
   * `view` is the URL, which is right — but a route change is a round trip to
   * the server for the next segment's payload, and until it lands the old
   * screen is still on screen. Clicking Open on the Atlas therefore felt like
   * nothing had happened. The screens are client components with their data
   * already in the bundle, so there is nothing to wait for: we switch
   * immediately and let the URL catch up.
   */
  const [pending, setPending] = useState<{ view: View; wf: Workflow } | null>(
    null,
  );
  const view = pending?.view ?? committed;
  const workflow: Workflow = pending?.wf ?? committedWf;

  /* The push landed (or the user went back / forward, which is also a truth we
     must not argue with) — stop overriding it. */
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
    /* A freshly registered account lands on /atlas?welcome=1 — but a first-time
       visitor who signed in normally is just as new, and the walk was only ever
       reachable through that one query string, which is why it looked missing.
       Either signal starts it: the teaching header on the Atlas, the guide on
       the surface it opens, and an empty thread sidebar until they build one. */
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

  /** Navigate, carrying the workflow. Defaults to wherever we already are. */
  const go = useCallback(
    (v: View, wf: Workflow = workflow) => {
      setPending({ view: v, wf });
      router.push(href(v, wf));
    },
    [router, workflow],
  );

  /* ---- timed sequences ---- */

  const startResolve = useCallback(
    (kind: PlanKind, wf: Workflow) => {
      if (settleT.current) clearTimeout(settleT.current);
      if (resIv.current) clearInterval(resIv.current);
      /* The resolve narration is the recipe's own beats — see derivePlan. */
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

  /**
   * How long one step of a build holds before the next lands, per screen.
   *
   * Deliberately slow. These screens are assembled — a model is read, movements
   * are reconciled, a worklist is sorted — and a build that finishes in 300ms
   * reads as a page that was already sitting there. The pace is the honesty:
   * you watch it being made, in the order it is made.
   */
  const BUILD_STEP_MS: Record<string, number> = {
    surface: 900,
    review: 780,
    focus: 620,
  };

  /**
   * Screens already assembled in this session, so returning to one is instant.
   *
   * This is the difference between "being built" and "being loaded". A screen
   * is built once; pressing Back to a surface you were just looking at should
   * put it in front of you, not replay four seconds of assembly you have
   * already watched. Asking for the work again — running a thread, confirming a
   * plan — is a new build, and says so by passing `force`.
   */
  const built = useRef<Set<string>>(new Set());

  /**
   * Build the screen out, step by step. Restartable: landing on the same view
   * again (running a thread you are already looking at) rebuilds it.
   */
  const startBuild = useCallback(
    (v: View, wf: Workflow, force = false) => {
      if (revIv.current) clearInterval(revIv.current);
      const beats = buildBeatsFor(v, wf);
      const key = `${v}:${wf}`;
      if (force) built.current.delete(key);

      /* A screen with nothing written up for it (the Atlas) is simply there. */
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

  /* ---- handlers (ported 1:1 from the prototype class) ---- */

  /**
   * Arriving anywhere builds that screen. In the prototype a screen was only
   * reachable through a handler, so the animation always got kicked off by the
   * click; now that every screen is a real URL, a deep link, a refresh or a
   * back button has to start it too. Keying on view + workflow covers all of
   * them, including moving between the two workflows' surfaces.
   */
  useEffect(() => {
    startBuild(view, workflow);
  }, [view, workflow, startBuild]);

  /**
   * Opening a thread RUNS its skill.
   *
   * Deliberately a separate effect from `startBuild`, and deliberately keyed the
   * same way. The reveal is presentation — how fast the cards appear — while this
   * is the actual work, and they must not be entangled: a run that takes longer
   * than the animation should not stall the screen, and a screen that has already
   * animated should not re-run the skill.
   *
   * Surfaces are excluded. A surface is read from the graph's stored figures, not
   * produced by a run; only a thread is a skill.
   */
  useEffect(() => {
    if (view !== "review" && view !== "focus") return;

    const kind: ThreadKind = view === "focus" ? "focus" : "review";
    const key = `${kind}:${workflow}`;
    const skill = skillForKind(kind, workflow);
    const graphId = graphIdFor(workflow);

    /* Focus has no declared skill in the service's library, and a workflow with
       no finalized graph has nothing to run against. Both are real states, and
       saying which one it is beats a spinner that never resolves. */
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
  }, [view, workflow, setState]);

  const openPlan = useCallback(
    (kind: PlanKind, type: string, label: string) => {
      /* A Focus is always a slice of the book, so it stays in Revenue; every
         other thread type is a thread about wherever you are standing. */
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
      setState({
        plan: { kind, type, label, wf },
        planBeats: planBeatsLive(kind, wf),
        beatPicker: false,
        beatPickerAll: false,
        planScope: scope,
        dedupDismissed: false,

        /* Collapsed on open: the beats are the point, the model is the receipt. */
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
    [setState, startResolve, workflow],
  );

  const store = useMemo<Store>(() => {
    const runView = (kind: string, wf: Workflow) => {
      const k: View = kind === "focus" ? "focus" : "review";
      setState({ plan: null, newPickerOpen: false, reveal: 0 });
      go(k, wf);
      startBuild(k, wf, true);
    };

    /** Reorder or drop a beat, keeping the list in bounds. */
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
      onToggleAssistant: () =>
        setState((s) => ({ assistantOpen: !s.assistantOpen })),

      onOpenNode: (id) => {
        /* Only the two written-up workflows open; the rest of the map is
           drawn and named but not walkable yet. */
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

      toggleModel: () => setState((s) => ({ modelView: !s.modelView })),
      onDismissGuide: () => setState({ surfaceGuide: false }),
      onSelectBlock: (block, title) =>
        setState({
          selectedBlock: block,
          blockTitle: title ?? null,
          deepAnswer: null,
        }),
      onCloseDeepen: () =>
        setState({ selectedBlock: null, blockTitle: null, deepAnswer: null }),
      /**
       * Asking a deepening question — a real atom against the context graph.
       *
       * The prototype answered from a written lookup of question -> prose. That
       * was then replaced by a sentence saying the warehouse was unreachable,
       * which outlived its truth: the warehouse is reachable, so the question is
       * now actually computed.
       *
       * The subject is the workflow's GOAL metric. A block-specific subject would
       * be better — asking about the drivers block should ask about a driver —
       * but the deepening questions come from the skill's `deepening`-tier steps,
       * which are declared per skill and not per block, so there is nothing to
       * key a per-block metric off yet. Named here rather than guessed silently.
       */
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

        /* A funnel atom takes the ordered stage metrics instead of a single
           metric, and 400s if given `metric_name` — it is the one atom whose
           subject is a sequence rather than a number. */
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

      /**
       * Promoting an answer MATERIALIZES it.
       *
       * Pinning to React state was the whole of "promote" before; a promoted
       * answer is meant to outlive the session, so the atom is re-run through
       * /api/atoms/materialize, which persists it as a retrievable instance. The
       * pin happens immediately either way — the persist is what makes it durable,
       * not what makes it visible, so a slow write must not delay the UI.
       */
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
      /* Every skill the picker offers came from the service, and only a
         runnable one is offered as a thread — so the name is the label. */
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
        /* Collapsing back to five on close: the next plan is a new decision, and
           reopening onto a dozen options undoes the point of the cap. */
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

      /* "Open it" — the existing thread, rather than a near-duplicate of it. */
      onDedupOpen: () => {
        setState({ plan: null, selectedBlock: null, reveal: 0 });
        go("review", "revenue");
        startBuild("review", "revenue", true);
      },

      /* "Build a new one" — dismisses the banner and leaves the plan standing. */
      onDedupBuildNew: () => setState({ dedupDismissed: true }),
      onCancelPlan: () =>
        setState({ plan: null, scopeMenu: null, beatPicker: false, beatPickerAll: false }),
      onRunPlan: () => {
        const p = state.plan;
        if (!p) return;

        /* The plan IS the build order, so the order it was confirmed in travels
           with what it built — otherwise ↑ / ↓ moved a card in the overlay and
           nothing in the output. */
        const order = state.planBeats.map((b) => b.q);

        /* A SURFACE plan has nothing to build. A surface is not a thread: it is
           not saved, not listed in the rail, and running it does not navigate
           anywhere — you are already looking at it. Confirming one applies the
           order to the screen behind the overlay and closes. */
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
          startBuild("surface", p.wf, true);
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
        /* The first-run walk ends where it was going: a thread of your own. */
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
        startBuild(builtView, p.wf, true);
        if (toastT.current) clearTimeout(toastT.current);
        toastT.current = setTimeout(() => setState({ toast: null }), 3200);
      },
      onOpenReview: () => openPlan("review", "Review", "Review"),

      /* The surface's own plan. Not a thread — confirming it reorders the screen
         you are already looking at, so it opens from the surface itself. */
      onOpenSurfacePlan: () => openPlan("surface", "Surface", "Surface"),

      /* A Focus is always pulled out of the Revenue book, whichever review
         it was reached from. */
      onOpenFocus: () => {
        setState({ focusReturn: "review", reveal: 0 });
        go("focus", "revenue");
        startBuild("focus", "revenue", true);
      },
      onBackToLive: () => go("surface"),
      onBackToReview: () =>
        go(state.focusReturn === "surface" ? "surface" : "review"),

      /* The demo jumps name Revenue's blocks and rows, so they land there
         rather than pointing at a block the current workflow hasn't got. */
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
