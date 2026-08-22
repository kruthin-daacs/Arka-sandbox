"use client";


import { useCallback, useEffect, useRef, useState } from "react";

import type { PlatingPlan } from "@/lib/agents/render";
import type { Facts, Verdict } from "@/lib/lab/validate";
import { RUNNABLE_WORKFLOWS, type Workflow } from "@/lib/types";


const BUDGET_MS = 300_000;

export interface JudgedSurface {
  plating: PlatingPlan;
  facts: Facts;
  verdict: Verdict;
  renderable: boolean;
  attempts: number;
  skill: string;
  recipeId: string;
  contextGraphId: string;
  error?: string;
}

export type JudgedState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "error"; reason: string }
  | { status: "unjudged"; surface: JudgedSurface; reason: string }
  | { status: "rejected"; surface: JudgedSurface }
  | { status: "ready"; surface: JudgedSurface };

export function useJudgedSurface(workflow: Workflow, order?: string[]): {
  state: JudgedState;
  reload: () => void;
} {

  const [state, setState] = useState<JudgedState>(() =>
    RUNNABLE_WORKFLOWS.includes(workflow) ? { status: "loading" } : { status: "idle" },
  );
  const [nonce, setNonce] = useState(0);
  const orderKey = order?.join("\n") ?? "";

  const live = useRef(0);

  const reload = useCallback(() => setNonce((n) => n + 1), []);

  useEffect(() => {
    if (!RUNNABLE_WORKFLOWS.includes(workflow)) {
      setState({ status: "idle" });
      return;
    }

    const ticket = ++live.current;
    const abort = new AbortController();
    setState({ status: "loading" });

    const expiry = setTimeout(() => abort.abort("budget"), BUDGET_MS);

    (async () => {
      try {
        const params = new URLSearchParams({ w: workflow });
        if (orderKey) params.set("order", orderKey);
        const response = await fetch(`/api/agents/surface?${params}`, {
          cache: "no-store",
          signal: abort.signal,
        });
        const body = (await response.json()) as JudgedSurface & { error?: string };
        if (ticket !== live.current) return;


        if (!body.plating) {
          setState({
            status: "error",
            reason: body.error ?? "the judged surface could not be produced",
          });
          return;
        }

        if (body.renderable) {
          setState({ status: "ready", surface: body });
          return;
        }


        if (body.error) {
          setState({ status: "unjudged", surface: body, reason: body.error });
          return;
        }

        setState({ status: "rejected", surface: body });
      } catch (error) {
        if (ticket !== live.current) return;
        if ((error as Error).name === "AbortError") {

          if (abort.signal.reason === "budget") {
            setState({
              status: "error",
              reason: `the judged surface did not finish within ${BUDGET_MS / 1000}s. The usual cause is the warehouse behind the intelligence layer being unreachable, which makes fact assembly fail slowly rather than fast.`,
            });
          }
          return;
        }
        setState({
          status: "error",
          reason: `the judged surface could not be fetched — ${(error as Error).message}`,
        });
      } finally {
        clearTimeout(expiry);
      }
    })();

    return () => {
      clearTimeout(expiry);
      abort.abort("unmount");
    };
  }, [workflow, nonce, orderKey]);

  return { state, reload };
}
