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
  ADDABLE_BEATS,
  DEEPEN,
  SKILL_MAP,
  buildBeatsFor,
  planBeatsFor,
  resolveBeatsFor,
} from "./data";
import { deriveWorkflowChrome, isWorkflow } from "./derive";
import type {
  BuiltThread,
  Plan,
  PlanBeat,
  PlanScope,
  RowState,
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

  /* Demo toggles for the two resting states, driven from the annotation strip. */
  demoEmpty: boolean;
  demoSteady: boolean;
}

const INITIAL: AppState = {
  planBeats: [],
  beatPicker: false,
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
  level: "Company",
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

  onOpenNode: (id: string) => void;
  onGotoAtlas: () => void;
  onToggleLevelMenu: () => void;
  onPickLevel: (level: string) => void;

  toggleModel: () => void;
  onDismissGuide: () => void;
  onSelectBlock: (block: string, title?: string) => void;
  onCloseDeepen: () => void;
  onAskChip: (q: string) => void;
  onPromote: () => void;
  onRowAct: (id: string) => void;
  onToggleMenu: (id: string) => void;
  onRowDefer: (id: string, kind: string) => void;

  openPlan: (kind: ThreadKind, type: string, label: string) => void;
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

export function AppProvider({ children }: { children: ReactNode }) {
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
    (kind: ThreadKind, wf: Workflow) => {
      if (settleT.current) clearTimeout(settleT.current);
      if (resIv.current) clearInterval(resIv.current);
      const beats = resolveBeatsFor(kind, wf);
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

  const openPlan = useCallback(
    (kind: ThreadKind, type: string, label: string) => {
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
        planBeats: planBeatsFor(kind, wf),
        beatPicker: false,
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
      onAskChip: (q) => {
        const block = state.selectedBlock;
        const a = (block && DEEPEN[block]?.answers[q]) || "";
        setState({ deepAnswer: a });
      },
      onPromote: () =>
        setState((s) => ({
          promoted: s.selectedBlock
            ? { ...s.promoted, [s.selectedBlock]: s.deepAnswer ?? "" }
            : s.promoted,
        })),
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
        const m = SKILL_MAP[skill];
        if (m) openPlan(m[0] as ThreadKind, m[1], m[1]);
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
        setState((s) => ({ beatPicker: !s.beatPicker }));
      },
      onAddBeat: (q) =>
        setState((s) => {
          const pick = (ADDABLE_BEATS[s.plan?.wf ?? "revenue"] ?? []).find(
            (p) => p.q === q,
          );
          if (!pick) return { beatPicker: false };
          return {
            planBeats: [...s.planBeats, { ...pick }],
            beatPicker: false,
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
        setState({ plan: null, scopeMenu: null, beatPicker: false }),
      onRunPlan: () => {
        const p = state.plan;
        if (!p) return;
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
          reveal: 0,
          surfaceGuide: false,
          firstRun: false,
          builtThreads: [item, ...s.builtThreads],
          toast: `“${title}” added to Your threads`,
        }));
        const builtView: View = p.kind === "review" ? "review" : "focus";
        go(builtView, p.wf);
        startBuild(builtView, p.wf, true);
        if (toastT.current) clearTimeout(toastT.current);
        toastT.current = setTimeout(() => setState({ toast: null }), 3200);
      },
      onOpenReview: () => openPlan("review", "Review", "Review"),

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
        const a = DEEPEN.goal?.answers["Why is NRR below 100%?"] ?? "";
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
