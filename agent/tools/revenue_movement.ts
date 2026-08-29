import { defineTool } from "eve/tools";
import { z } from "zod";

import { isFailure } from "../../lib/context/client.ts";
import { loadWorkflowGraph } from "../../lib/context/workflows.ts";
import { assembleRevenueFacts, type RevenueFacts } from "../../lib/facts/revenue.ts";
import { contextFailure, fail, ok } from "@/lib/agents/tool_result.ts";

const fmtUsd = (value: number | null | undefined, compact = false): string => {
  if (typeof value !== "number") return "unavailable";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: compact && Math.abs(value) >= 1000 ? 1 : 0,
    maximumFractionDigits: compact ? 1 : 2,
    notation: compact ? "compact" : "standard",
  }).format(value);
};

const fmtPct = (value: number | null | undefined): string => {
  if (typeof value !== "number") return "unavailable";
  return new Intl.NumberFormat("en-US", {
    style: "percent",
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format(value);
};

const sign = (value: number) => (value >= 0 ? "+" : "-");
const abs = (value: number) => Math.abs(value);
const LABELS: Record<string, string> = {
  new_mrr: "New MRR",
  expanded_mrr: "Expansion",
  contracted_mrr: "Contraction",
  churned_mrr: "Churn",
  active_paid_seats: "Active paid seats",
};

function movement(facts: RevenueFacts, name: string) {
  const movements = Array.isArray(facts.movements) ? facts.movements : [];
  return movements.find((m) => m.name === name);
}

function guardrail(facts: RevenueFacts, name: string) {
  const guardrails = Array.isArray(facts.guardrails) ? facts.guardrails : [];
  return guardrails.find((g) => g.name === name);
}

function bridgeLine(facts: RevenueFacts, name: string): string {
  const m = movement(facts, name);
  if (!m || typeof m.value !== "number") return `${name}: unavailable`;
  const label = LABELS[name] ?? name;
  if (m.value === 0) return `${label} $0`;
  const prefix = m.kind === "subtract" ? "-" : "+";
  return `${label} ${prefix}${fmtUsd(m.value, true)}`;
}

function buildAnswer(facts: RevenueFacts): string {
  const current = facts.goal.value;
  const prior = facts.goal.prior;
  const target = facts.goal.target;
  const delta =
    typeof current === "number" && typeof prior === "number" ? current - prior : null;
  const targetGap =
    typeof current === "number" && typeof target === "number" ? current - target : null;

  const churn = movement(facts, "churned_mrr");
  const churnPrior =
    churn && typeof churn.prior_value === "number" ? churn.prior_value : null;
  const churnWorsened =
    churn && typeof churn.value === "number" && typeof churnPrior === "number"
      ? churn.value > churnPrior
      : false;

  const concentration = Array.isArray(facts.concentration)
    ? facts.concentration.find((c) => c.movement === "churned_mrr")
    : null;
  const nrr = guardrail(facts, "nrr");
  const grr = guardrail(facts, "grr");
  const leading = facts.leading;

  const lines: string[] = [];

  lines.push(
    `MRR is up from ${fmtUsd(prior, true)} to ${fmtUsd(current, true)} (${delta === null ? "delta unavailable" : `${sign(delta)}${fmtUsd(abs(delta), true)}`} MoM).`,
  );

  if (targetGap !== null) {
    lines.push(
      targetGap >= 0
        ? `It is ${fmtUsd(targetGap, true)} above the ${fmtUsd(target, true)} target.`
        : `It is ${fmtUsd(abs(targetGap), true)} below the ${fmtUsd(target, true)} target.`,
    );
  }

  lines.push(
    `Bridge drivers: ${bridgeLine(facts, "new_mrr")}; ${bridgeLine(facts, "expanded_mrr")}; ${bridgeLine(
      facts,
      "contracted_mrr",
    )}; ${bridgeLine(facts, "churned_mrr")}.`,
  );

  const risks: string[] = [];
  if (churn && typeof churn.value === "number") {
    risks.push(
      churnWorsened && churnPrior !== null
        ? `churn worsened from ${fmtUsd(churnPrior, true)} to ${fmtUsd(churn.value, true)}`
        : `churn sits at ${fmtUsd(churn.value, true)}`,
    );
  }
  if (concentration) {
    risks.push(
      `${concentration.segment} carries ${fmtPct(concentration.share_of_mover)} of churn while holding ${fmtPct(
        concentration.share_of_base,
      )} of the book (${concentration.over_index}x over-index)`,
    );
  }
  if (nrr?.status === "critical" || grr?.status === "critical") {
    const parts = [nrr, grr]
      .filter((g): g is NonNullable<typeof g> => Boolean(g?.status === "critical"))
      .map((g) => `${g.name.toUpperCase()} ${fmtPct(g.value)} vs ${fmtPct(g.threshold)}`);
    risks.push(`${parts.join(" and ")} are breached`);
  }
  if (leading && typeof leading.value === "number" && typeof leading.prior === "number") {
    const moved = leading.value - leading.prior;
    if (moved < 0) {
      risks.push(`${LABELS[leading.name] ?? leading.name} dipped from ${leading.prior} to ${leading.value}`);
    }
  }

  if (risks.length > 0) {
    lines.push(`Read: growth is led by new business, but quality is pressured.`);
    lines.push(`Watchouts: ${risks.join("; ")}.`);
  } else {
    lines.push("Read: growth is led by new business, with no additional Revenue risk called out by the authored facts.");
  }

  return lines.join("\n");
}

export default defineTool({
  description:
    "Return the canonical concise answer for 'How is MRR moving?' from live Revenue facts. Use this instead of composing the answer from get_decision/query_atom. It separates current-vs-prior MRR movement from bridge drivers and formats pct guardrails correctly.",
  inputSchema: z.object({}),
  async execute() {
    const graph = await loadWorkflowGraph("revenue");
    if (isFailure(graph)) return contextFailure(graph, "revenue_movement");
    if ("reason" in graph) {
      return fail("MISSING_CONTEXT", graph.reason, {
        details: { available: graph.available },
        source: "revenue_movement",
      });
    }

    const facts = await assembleRevenueFacts(graph);
    return ok({
      answer: buildAnswer(facts),
      period: facts.period,
      source: { generated_from: "live context graph + warehouse" },
    }, "revenue_movement");
  },
});
