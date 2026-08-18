import { defineDynamic, defineInstructions } from "eve/instructions";

import { isFailure, listDecisions, listMetrics, listSkills } from "@/lib/context/client.ts";
import { isMiss, resolveWorkflows } from "@/lib/context/workflows.ts";
import { RUNNABLE_WORKFLOWS } from "@/lib/types.ts";

/**
 * The workspace's actual vocabulary, injected into the prompt at runtime.
 *
 * WHY THIS EXISTS. "Only answer about our data" is not enforceable as a rule a
 * model can follow — it has no way to tell an in-scope metric from a plausible
 * one. `activation_rate` and `retention_rate` are equally reasonable-sounding, and
 * an 8B model will answer about the second from world knowledge without noticing
 * it invented it.
 *
 * So the scope is stated as DATA: the real metric names, spaces and skills, read
 * live from the service. The model then has a concrete list to match a question
 * against, which turns a judgement call into a lookup. This is the difference
 * between a policy the model interprets and a boundary it can check.
 *
 * Resolved per session rather than baked at build time so that adding a metric to
 * the semantic layer changes the assistant's scope without a redeploy — and so a
 * build does not fail when the mirror is down.
 */
async function scopeContent(): Promise<string> {
  const [metrics, decisions, skills, resolved] = await Promise.all([
    listMetrics(),
    listDecisions(),
    listSkills(),
    resolveWorkflows(),
  ]);

  const lines: string[] = ["# What is in scope right now", ""];

  /* Degraded on purpose: if the catalogue cannot be read, the assistant must get
     MORE restrictive, not less. Saying "scope unknown" would invite it to fall
     back on world knowledge, so it is told to refuse everything instead. */
  if (isFailure(metrics)) {
    lines.push(
      "The metric catalogue could not be read, so nothing can be confirmed as in",
      "scope. Refuse every business question this turn and say the model is",
      "unreachable. Do not answer from your own knowledge.",
    );
    return lines.join("\n");
  }

  /* The spaces this product offers, as the warehouse spells them. The workspace
     models more than the flow does, and the assistant's scope has to be the
     flow's — otherwise it answers confidently about a space with no screen
     behind it, which reads as a feature and is really a leak. */
  const offeredSpaces = new Set(
    RUNNABLE_WORKFLOWS.map((wf) => {
      const binding = isFailure(resolved) ? null : resolved.bindings[wf];
      return binding && !isMiss(binding) ? binding.spaceName.toLowerCase() : null;
    }).filter((s): s is string => Boolean(s)),
  );

  const inScope = (scope: string | undefined) =>
    /* No scope declared means the metric is not attributable to a space; keep it
       rather than hide it, since a metric the model can't place is still a metric
       the workspace models. */
    !scope || offeredSpaces.size === 0 || offeredSpaces.has(scope.toLowerCase());

  const names = (metrics as unknown[])
    .map((m) => (typeof m === "string" ? { name: m } : (m as { name?: string; scope?: string })))
    .filter((m) => typeof m?.name === "string" && m.name.length > 0 && inScope(m.scope))
    .map((m) => m.name as string);

  lines.push(
    `These ${names.length} metric names are the ONLY metrics this workspace models.`,
    "A question about anything not on this list is out of scope — including",
    "metrics that sound like these but are not on it.",
    "",
    names.join(", "),
    "",
  );

  if (!isFailure(decisions)) {
    /* `name`, not `space_name` — the service returns space_name as null on every
       row, so reading it printed "? (dcg_9d898c08951f)" and told the assistant
       nothing about which graph is which. */
    const spaces = (decisions as { name?: string; context_graph_id?: string }[])
      .filter((d) => inScope(d.name))
      .map((d) => `${d.name ?? "?"} (${d.context_graph_id ?? "?"})`)
      .join("; ");
    if (spaces) lines.push(`Decision spaces and their context graph ids: ${spaces}.`, "");
  }

  if (!isFailure(skills)) {
    /* Only the skills an offered workflow actually runs. A skill file named for
       a workflow wins, so this is the same resolution the plan overlay uses. */
    const runnable = new Set(
      RUNNABLE_WORKFLOWS.flatMap((wf) => [wf as string, "review"]),
    );
    const declared = (skills as { skill_name?: string; cadence?: string }[])
      .filter((s) => {
        const available = new Set(
          (skills as { skill_name?: string }[]).map((x) => x.skill_name ?? ""),
        );
        /* `review` is only in scope as a fallback — if every offered workflow has
           its own skill file, the generic one is not reachable and listing it
           would invite a run nothing on screen corresponds to. */
        if (s.skill_name === "review") {
          return RUNNABLE_WORKFLOWS.some((wf) => !available.has(wf));
        }
        return runnable.has(s.skill_name ?? "");
      })
      .map((s) => `${s.skill_name ?? "?"} (${s.cadence ?? "?"})`)
      .join("; ");
    if (declared) lines.push(`Declared skills: ${declared}.`, "");
  }

  lines.push(
    "Use describe_model to confirm a metric's dimensions and grains before",
    "querying it. Never guess a dimension name.",
  );

  return lines.join("\n");
}

export default defineDynamic({
  events: {
    /* Per session, not per turn: the catalogue changes when someone edits the
       semantic layer, which does not happen mid-conversation, and three extra
       HTTP calls on every turn would be paid for nothing. */
    "session.started": async () => defineInstructions({ content: await scopeContent() }),
  },
});
