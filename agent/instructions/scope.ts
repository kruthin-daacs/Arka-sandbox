import { defineDynamic, defineInstructions } from "eve/instructions";

import {
  isFailure,
  listAltitudes,
  listAltitudeWorkflows,
  listDecisions,
  listMetrics,
  listSkills,
} from "@/lib/context/client.ts";
import { isMiss, resolveWorkflows } from "@/lib/context/workflows.ts";
import { RUNNABLE_WORKFLOWS } from "@/lib/types.ts";


async function scopeContent(): Promise<string> {
  const [metrics, decisions, skills, resolved, altitudes] = await Promise.all([
    listMetrics(),
    listDecisions(),
    listSkills(),
    resolveWorkflows(),
    listAltitudes(),
  ]);

  const lines: string[] = ["# What is in scope right now", ""];


  if (isFailure(metrics)) {
    lines.push(
      "The metric catalogue could not be read, so nothing can be confirmed as in",
      "scope. Refuse every business question this turn and say the model is",
      "unreachable. Do not answer from your own knowledge.",
    );
    return lines.join("\n");
  }


  const offeredSpaces = new Set(
    RUNNABLE_WORKFLOWS.map((wf) => {
      const binding = isFailure(resolved) ? null : resolved.bindings[wf];
      return binding && !isMiss(binding) ? binding.spaceName.toLowerCase() : null;
    }).filter((s): s is string => Boolean(s)),
  );

  const inScope = (scope: string | undefined) =>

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

    const spaces = (decisions as { name?: string; context_graph_id?: string }[])
      .filter((d) => inScope(d.name))
      .map((d) => `${d.name ?? "?"} (${d.context_graph_id ?? "?"})`)
      .join("; ");
    if (spaces) lines.push(`Decision spaces and their context graph ids: ${spaces}.`, "");
  }

  if (!isFailure(altitudes)) {
    const rows = await Promise.all(
      (altitudes as { altitude_id: string; name: string }[]).map(async (altitude) => {
        const workflows = await listAltitudeWorkflows(altitude.altitude_id);
        if (isFailure(workflows)) return `${altitude.name}: unavailable`;
        const names = (workflows as { name?: string | null }[])
          .map((w) => w.name)
          .filter((n): n is string => Boolean(n));
        return `${altitude.name}: ${names.length ? names.join(", ") : "no finalized workflows"}`;
      }),
    );
    if (rows.length) lines.push(`Altitude map: ${rows.join("; ")}.`, "");
  }

  if (!isFailure(skills)) {

    const runnable = new Set(
      RUNNABLE_WORKFLOWS.flatMap((wf) => [wf as string, "review"]),
    );
    const declared = (skills as { skill_name?: string; cadence?: string }[])
      .filter((s) => {
        const available = new Set(
          (skills as { skill_name?: string }[]).map((x) => x.skill_name ?? ""),
        );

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
    "Use list_altitudes to browse top-down scopes. Use describe_model to confirm",
    "a metric's dimensions and grains before querying it. Use describe_semantic_model",
    "for entity, activity, workspace, or metric-definition questions. Never guess",
    "a dimension name.",
  );

  return lines.join("\n");
}

export default defineDynamic({
  events: {

    "session.started": async () => defineInstructions({ content: await scopeContent() }),
  },
});
