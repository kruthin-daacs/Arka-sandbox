#!/usr/bin/env node

// Does the client boundary still line up with the deployed backend?
//
// Every other validator in this repo reads checked-in fixtures, so none of them
// can see a path rename, a singular/plural field swap, or a space name that
// stopped matching. Those are the failures that have actually happened. This
// script is the only one that talks to the live service.
//
// It asserts VALUES, not just shapes. "200 and an array" would have passed
// while every by-segment read returned MISSING_DIMENSION, and would have passed
// while the surface reported a six-month total as one month's figure.
//
//   node --env-file=.env.local tools/check-wiring.mjs
//   node --env-file=.env.local tools/check-wiring.mjs --quick   # skip the skill run
//
// Read-only: nothing here creates, materializes, or deletes.

import {
  contextConfigured,
  dimensionValues,
  getActivity,
  getAtomInstance,
  getAtomicInsight,
  getDecision,
  getEntity,
  getMetricDefinition,
  getSkill,
  getWorkspace,
  isFailure,
  listActivities,
  listAltitudeWorkflows,
  listAltitudes,
  listAtomInstances,
  listAtomicInsights,
  listDecisions,
  listEntities,
  listMetrics,
  listSkills,
  listWorkspaces,
  metricDimensions,
  metricGrains,
  queryAtom,
  runInsight,
  runSkill,
  workspaceId,
} from "../lib/context/client.ts";
import { assembleRevenueFacts } from "../lib/facts/revenue.ts";
import { resolveWorkflows, isMiss } from "../lib/context/workflows.ts";
import { composeRecipes, composeWorkflow } from "../lib/context/compose.ts";

const quick = process.argv.includes("--quick");

const dim = (s) => `\x1b[2m${s}\x1b[0m`;
const red = (s) => `\x1b[31m${s}\x1b[0m`;
const green = (s) => `\x1b[32m${s}\x1b[0m`;
const bold = (s) => `\x1b[1m${s}\x1b[0m`;

let failures = 0;
let passes = 0;

function ok(name, detail) {
  passes += 1;
  console.log(`  ${green("✓")} ${name}${detail ? dim(`  ${detail}`) : ""}`);
}

function bad(name, why) {
  failures += 1;
  console.log(`  ${red("✗")} ${name}`);
  console.log(`      ${red(why)}`);
}

// `check` runs a call and asserts an invariant over its result. `invariant`
// returns a string to describe a pass, or throws to fail.
async function check(name, call, invariant) {
  let result;
  try {
    result = await call();
  } catch (error) {
    bad(name, `threw — ${error.message}`);
    return null;
  }
  if (isFailure(result)) {
    bad(name, result.error);
    return null;
  }
  try {
    ok(name, invariant ? invariant(result) : undefined);
    return result;
  } catch (error) {
    bad(name, error.message);
    return result;
  }
}

function expect(condition, message) {
  if (!condition) throw new Error(message);
}

function section(title) {
  console.log(bold(`\n${title}`));
}

// ── configuration ─────────────────────────────────────────────────────────

section("configuration");
if (!contextConfigured()) {
  console.error(
    red("  not configured — set CONTEXT_WORKSPACE_ID in .env.local and re-run with --env-file"),
  );
  process.exit(1);
}
const WS = workspaceId();
ok("context configured", `workspace ${WS}`);

// ── workspace ─────────────────────────────────────────────────────────────

section("workspace");

await check("listWorkspaces", listWorkspaces, (rows) => {
  expect(Array.isArray(rows), `expected an array, got ${typeof rows}`);
  expect(rows.length > 0, "no workspaces returned");
  const mine = rows.find((w) => w.workspace_id === WS);
  expect(mine, `CONTEXT_WORKSPACE_ID ${WS} is not among ${rows.map((w) => w.workspace_id).join(", ")}`);
  expect(mine.semantic_yaml_path, "workspace declares no semantic_yaml_path");
  return `${rows.length} workspace(s), ours present`;
});

await check("getWorkspace", () => getWorkspace(), (w) => {
  expect(w.workspace_id === WS, `asked for ${WS}, got ${w.workspace_id}`);
  expect(w.clickhouse_database, "no clickhouse_database on the workspace");
  return `${w.name} → ${w.clickhouse_database}`;
});

// ── context graphs ────────────────────────────────────────────────────────

section("context graphs");

const decisions = await check("listDecisions", () => listDecisions(), (rows) => {
  expect(Array.isArray(rows), "expected an array");
  expect(rows.length > 0, "no context graphs — every screen will render empty");
  // The summary is projected from context_data in client.ts. If that projection
  // breaks, these come back null and every workflow binding silently misses.
  const nameless = rows.filter((d) => !d.name);
  expect(nameless.length === 0, `${nameless.length} graph(s) project a null name — the DecisionSummary projection is broken`);
  const goalless = rows.filter((d) => !d.goal_metric);
  expect(goalless.length === 0, `${goalless.length} graph(s) project no goal_metric`);
  return `${rows.length}: ${rows.map((d) => d.name).join(", ")}`;
});

if (decisions) {
  const revenue = decisions.find((d) => /revenue/i.test(d.name ?? ""));
  if (!revenue) {
    bad("revenue graph present", `no graph named like "revenue" among ${decisions.map((d) => d.name).join(", ")}`);
  } else {
    await check("getDecision(revenue)", () => getDecision(revenue.context_graph_id), (g) => {
      // The live payload has no dcg_config; client.ts synthesises it from
      // context_data. Fifteen call sites read it, so its absence is fatal.
      expect(g.dcg_config, "no dcg_config — the context_data → dcg_config adaptation in client.ts is broken");
      expect(g.dcg_config.goal_metric?.name, "dcg_config carries no goal_metric.name");
      expect(g.dcg_config.space_name, "dcg_config carries no space_name");
      expect(g.status === "finalized", `graph is ${g.status}, not finalized — its figures are not persisted`);
      return `${g.dcg_config.space_name} · goal ${g.dcg_config.goal_metric.name} · ${g.status}`;
    });
  }
}

await check("resolveWorkflows", resolveWorkflows, ({ bindings }) => {
  // Space names arrive as prose ("Revenue Engine") and aliases are slugs.
  // This binding has broken twice; it is the reason spaceSlug exists.
  const missed = Object.values(bindings).filter(isMiss);
  expect(
    missed.length === 0,
    `unbound: ${missed.map((m) => `${m.workflow} (${m.reason})`).join("; ")}`,
  );
  return Object.values(bindings).map((b) => `${b.workflow}→${b.spaceName}`).join(", ");
});

// ── altitudes ─────────────────────────────────────────────────────────────

section("altitudes");

const altitudes = await check("listAltitudes", () => listAltitudes(), (rows) => {
  expect(Array.isArray(rows) && rows.length > 0, "no altitudes returned");
  expect(rows.every((a) => a.altitude_id && a.name), "an altitude is missing altitude_id or name");
  return `${rows.length}: ${rows.map((a) => a.name).join(", ")}`;
});

if (altitudes?.length) {
  await check(
    "listAltitudeWorkflows",
    () => listAltitudeWorkflows(altitudes[0].altitude_id),
    (rows) => {
      expect(Array.isArray(rows), "expected an array");
      return `${rows.length} workflow(s) on ${altitudes[0].name}`;
    },
  );
}

// ── semantic layer ────────────────────────────────────────────────────────

section("semantic layer");

const metrics = await check("listMetrics", () => listMetrics(), (rows) => {
  expect(Array.isArray(rows), "expected an array");
  expect(rows.length > 0, "the metric catalogue is empty");
  expect(rows.every((m) => m.name), "a metric has no name");
  return `${rows.length} metric(s)`;
});

// Every metric the revenue graph declares must exist in the catalogue, or the
// surface will cite a metric the semantic layer cannot resolve.
if (decisions && metrics) {
  const revenue = decisions.find((d) => /revenue/i.test(d.name ?? ""));
  if (revenue) {
    const graph = await getDecision(revenue.context_graph_id);
    if (!isFailure(graph)) {
      const cfg = graph.dcg_config ?? {};
      const declared = [
        cfg.goal_metric?.name,
        ...(cfg.driver_metrics ?? []).map((m) => m.name),
        ...(cfg.guardrail_metrics ?? []).map((m) => m.name),
        ...(cfg.input_lever_metrics ?? []).map((m) => m.name),
      ].filter(Boolean);
      const have = new Set(metrics.map((m) => m.name));
      const missing = [...new Set(declared)].filter((n) => !have.has(n));
      if (missing.length) {
        bad("revenue metrics all in catalogue", `absent from the semantic layer: ${missing.join(", ")}`);
      } else {
        ok("revenue metrics all in catalogue", `${new Set(declared).size} declared, all resolvable`);
      }
    }
  }
}

await check("getMetricDefinition(arr)", () => getMetricDefinition("arr"), (m) => {
  expect(m.name === "arr", `asked for arr, got ${m.name}`);
  expect(m.type, "metric definition carries no type");
  return `${m.type}${m.scope ? ` · ${m.scope}` : ""}`;
});

// POST /data-metric-dimensions — a different body shape from the GETs, so it
// breaks independently of them.
await check("metricDimensions(arr)", () => metricDimensions("arr"), (d) => {
  const keys = Object.keys(d ?? {});
  expect(keys.length > 0, "no dimensions returned for arr");
  return `${keys.length} key(s)`;
});

await check("metricGrains(arr)", () => metricGrains("arr"), (d) => {
  const grains = d?.arr ?? Object.values(d ?? {})[0];
  expect(Array.isArray(grains) && grains.length > 0, "no grains returned for arr");
  return grains.join(", ");
});

await check("dimensionValues(segment)", () => dimensionValues("segment"), (v) => {
  expect(Array.isArray(v) && v.length > 0, "no values for the segment dimension");
  return v.join(", ");
});

await check("listEntities", () => listEntities(), (rows) => {
  expect(Array.isArray(rows) && rows.length > 0, "no entities returned");
  return `${rows.length} entit(ies)`;
});

const entities = await listEntities();
if (!isFailure(entities) && entities.length) {
  await check(`getEntity(${entities[0].name})`, () => getEntity(entities[0].name), (e) => {
    expect(e.name, "entity has no name");
    expect(Array.isArray(e.primary_key), "entity declares no primary_key");
    return `${e.source} · pk ${e.primary_key.join("+")}`;
  });
}

const activities = await check("listActivities", () => listActivities(), (bySpace) => {
  const spaces = Object.keys(bySpace ?? {});
  expect(spaces.length > 0, "no activity spaces returned");
  return `${spaces.length} space(s)`;
});

if (activities) {
  const first = Object.values(activities).flat()[0];
  if (first?.name) {
    await check(`getActivity(${first.name})`, () => getActivity(first.name), (a) => {
      expect(a.name, "activity has no name");
      return a.space ?? "";
    });
  }
}

// ── atoms ─────────────────────────────────────────────────────────────────

section("atoms");

const atoms = await check("listAtomicInsights", () => listAtomicInsights(), (rows) => {
  expect(Array.isArray(rows) && rows.length > 0, "the atom catalogue is empty");
  const implemented = rows.filter((a) => (a.insight_type ?? []).length > 0);
  expect(implemented.length > 0, "no atom declares an insight_type — resolveAtomId will always miss");
  return `${rows.length} atom(s), ${implemented.length} implemented`;
});

if (atoms?.length) {
  await check("getAtomicInsight(A1)", () => getAtomicInsight("A1"), (a) => {
    expect(a.atomic_insight_id === "A1", `asked for A1, got ${a.atomic_insight_id}`);
    return a.name;
  });
}

await check("listAtomInstances", () => listAtomInstances(), (rows) => {
  expect(Array.isArray(rows), "expected an array");
  return `${rows.length} instance(s)`;
});

const instances = await listAtomInstances();
if (!isFailure(instances) && instances.length) {
  const id = instances[0].instance_id ?? instances[0].id;
  if (id) {
    await check("getAtomInstance", () => getAtomInstance(id), () => "resolved");
  }
}

// The window comes from the graph so this stays correct as the data moves.
let WINDOW = { from: "2026-01-01", to: "2026-06-30" };
if (decisions) {
  const revenue = decisions.find((d) => /revenue/i.test(d.name ?? ""));
  if (revenue) {
    const g = await getDecision(revenue.context_graph_id);
    if (!isFailure(g) && g.dcg_config?.fromtime && g.dcg_config?.totime) {
      WINDOW = { from: g.dcg_config.fromtime, to: g.dcg_config.totime };
    }
  }
}

await check(
  "queryAtom(A1, arr)",
  () => queryAtom("A1", { fromtime: WINDOW.from, totime: WINDOW.to, metric_name: "arr" }),
  (r) => {
    // workspace_id belongs in the BODY here. Sent as a query param it returns
    // 422 Field required, which is how every atom call used to fail.
    expect(Array.isArray(r.data), "no data array on the atom result");
    expect(r.data.length > 0, "the atom returned no rows");
    return `${r.data.length} row(s)`;
  },
);

// Breakdown atoms validate on the SINGULAR `dimension`. A one-element
// `dimensions` array is rejected with MISSING_DIMENSION — that bug silently
// emptied every composition and concentration read on the surface.
await check(
  "runInsight(contributor, dimensions:[segment])",
  () =>
    runInsight({
      insight_type: "contributor",
      from_time: WINDOW.from,
      to_time: WINDOW.to,
      metric: "arr",
      dimensions: ["segment"],
    }),
  (r) => {
    expect(Array.isArray(r.data), "no data array");
    expect(r.data.length > 0, "empty breakdown — a plural `dimensions` is not reaching the singular field");
    const keyed = r.data.filter((row) => typeof row.segment === "string");
    expect(keyed.length > 0, "rows carry no segment key");
    return `${keyed.length} segment(s): ${keyed.map((row) => row.segment).join(", ")}`;
  },
);

await check(
  "runInsight(summary)",
  () =>
    runInsight({
      insight_type: "summary",
      from_time: WINDOW.from,
      to_time: WINDOW.to,
      metric: "arr",
    }),
  (r) => {
    expect(Array.isArray(r.data) && r.data.length > 0, "summary returned no rows");
    return `${r.data.length} row(s)`;
  },
);

// ── skills ────────────────────────────────────────────────────────────────

section("skills");

const skills = await check("listSkills", () => listSkills(), (rows) => {
  expect(Array.isArray(rows) && rows.length > 0, "no skills on the service");
  return rows.map((s) => s.skill_name).join(", ");
});

if (skills?.length) {
  await check(`getSkill(${skills[0].skill_name})`, () => getSkill(skills[0].skill_name), (s) => {
    expect(Array.isArray(s.steps) && s.steps.length > 0, "skill declares no steps");
    return `${s.steps.length} step(s)`;
  });
}

// The service renamed its skills from operate/review to bridge_*/funnel_* and
// every workflow silently resolved to nothing: listSkills still returned four
// rows, so a shape-only check stayed green while no workflow could run a skill.
// Assert the BINDING, not just the catalogue.
await check("every workflow binds to a real skill", composeRecipes, (composed) => {
  const recipes = composed.value ?? {};
  const keys = Object.keys(recipes);
  expect(keys.length > 0, `no recipe resolved — ${JSON.stringify(composed.provenance)}`);
  const available = new Set((skills ?? []).map((s) => s.skill_name));
  const dangling = keys.filter((k) => !available.has(recipes[k].skill));
  expect(
    dangling.length === 0,
    `resolved to skills the catalogue does not serve: ${dangling
      .map((k) => `${k}→${recipes[k].skill}`)
      .join(", ")}`,
  );
  const beatless = keys.filter((k) => (recipes[k].beats ?? []).length === 0);
  expect(beatless.length === 0, `resolved but carry no beats: ${beatless.join(", ")}`);
  return keys.map((k) => `${k}→${recipes[k].skill}`).join(", ");
});

if (!quick && skills?.length && decisions) {
  const revenue = decisions.find((d) => /revenue/i.test(d.name ?? ""));
  if (revenue) {
    await check(
      `runSkill(${skills[0].skill_name})`,
      () => runSkill(skills[0].skill_name, revenue.context_graph_id, { fromtime: WINDOW.from, totime: WINDOW.to }),
      (r) => {
        expect(Array.isArray(r.steps) && r.steps.length > 0, "the run returned no steps");
        const ran = r.steps.filter((s) => s.status === "ok").length;
        expect(ran > 0, "no step in the run reached ok");
        return `${ran}/${r.steps.length} step(s) ok`;
      },
    );
  }
}

// ── facts invariants ──────────────────────────────────────────────────────
//
// The boundary can be perfectly wired and the figures still wrong. These are
// the assertions that caught the period bug: the shape was always fine.

section("facts invariants (revenue)");

if (decisions) {
  const revenue = decisions.find((d) => /revenue/i.test(d.name ?? ""));
  const graph = revenue ? await getDecision(revenue.context_graph_id) : null;

  if (!graph || isFailure(graph)) {
    bad("assembleRevenueFacts", "could not load the revenue graph");
  } else {
    let facts;
    try {
      facts = await assembleRevenueFacts(graph);
    } catch (error) {
      bad("assembleRevenueFacts", `threw — ${error.message}`);
    }

    if (facts) {
      ok("assembleRevenueFacts", `${facts.gaps.length} gap(s)`);

      // "This period" must be the LATEST period in the window, not its first.
      const cfg = graph.dcg_config ?? {};
      try {
        const grain = (cfg.cadences?.[0] ?? "monthly").replace(/ly$/, "");
        const firstLabel = grain === "month" ? String(cfg.fromtime).slice(0, 7) : cfg.fromtime;
        const lastLabel = grain === "month" ? String(cfg.totime).slice(0, 7) : cfg.totime;
        expect(
          facts.period.current !== firstLabel || firstLabel === lastLabel,
          `period.current is ${facts.period.current}, the window's FIRST period — it should be the latest (${lastLabel})`,
        );
        expect(
          facts.period.current === lastLabel,
          `period.current is ${facts.period.current}, expected the window's last period ${lastLabel}`,
        );
        ok("period is the window's latest", `${facts.period.prior} → ${facts.period.current}`);
      } catch (error) {
        bad("period is the window's latest", error.message);
      }

      // A split that does not sum to its headline means the two were read over
      // different windows. This is what caught the second period bug.
      //
      // Only additive metrics though: arpu and nrr are ratios, and segment
      // values of a ratio are not supposed to sum to anything.
      const catalogue = await listMetrics();
      const additive = new Set(
        isFailure(catalogue) ? [] : catalogue.filter((m) => m.type === "simple").map((m) => m.name),
      );

      // An empty split is not "nothing to check" — for an additive mover on a
      // graph that declares a primary dimension it is a failed read, and it must
      // either be explained by a gap or reported here. Skipping quietly is how a
      // broken breakdown looks identical to a quiet period.
      const explainsSplits = facts.gaps.some((g) =>
        /WAREHOUSE UNREADABLE|by [a-z_]+/i.test(g),
      );

      for (const mover of facts.movements) {
        if (!additive.has(mover.metric)) continue;
        const parts = Object.values(mover.by_segment ?? {});
        if (!parts.length) {
          if (explainsSplits) {
            ok(`${mover.name} split absent`, "explained by a gap");
          } else {
            bad(
              `${mover.name} splits present`,
              "by_segment is empty and no gap explains why — a failed breakdown is rendering as a quiet period",
            );
          }
          continue;
        }
        const sum = parts.reduce((a, b) => a + b, 0);
        const headline = mover.value;
        if (headline === null) continue;
        const drift = Math.abs(sum - Math.abs(headline));
        const tolerance = Math.max(Math.abs(headline) * 0.01, 0.5);
        if (drift <= tolerance) {
          ok(`${mover.name} splits sum to headline`, `${sum} ≈ ${headline}`);
        } else {
          bad(
            `${mover.name} splits sum to headline`,
            `segments sum to ${sum} but the headline is ${headline} — the split and the value were read over different windows`,
          );
        }
      }

      // A share taken from a ratio metric is meaningless — it must not appear.
      try {
        const bogus = (facts.concentration ?? []).filter((c) => !additive.has(c.movement));
        expect(
          bogus.length === 0,
          `concentration reports a share for non-additive metric(s): ${bogus.map((c) => c.movement).join(", ")} — you cannot take a share of a ratio`,
        );
        ok("concentration only covers additive metrics", `${facts.concentration.length} row(s)`);
      } catch (error) {
        bad("concentration only covers additive metrics", error.message);
      }

      // Shares are shares.
      try {
        const shares = Object.values(facts.base_by_segment ?? {});
        expect(
          shares.length > 0 || explainsSplits,
          "base_by_segment is empty and no gap explains why — composition will render blank with no reason given",
        );
        if (shares.length) {
          const total = shares.reduce((a, b) => a + b, 0);
          expect(Math.abs(total - 1) < 0.02, `base_by_segment sums to ${total.toFixed(4)}, not 1`);
          ok("base_by_segment sums to 1", total.toFixed(4));
        }
      } catch (error) {
        bad("base_by_segment sums to 1", error.message);
      }

      // The overlay chrome is composed through lib/context/compose.ts, not
      // through the agent FACTS route. It once read context_data directly and
      // showed whole-window aggregates beside a current-period judgment. Keep
      // the two surfaces locked together.
      try {
        const overlay = await composeWorkflow("revenue");
        expect(overlay.goal?.raw === facts.goal.value, `overlay goal is ${overlay.goal?.raw}, facts goal is ${facts.goal.value}`);
        expect(overlay.goal?.target === facts.goal.target, `overlay target is ${overlay.goal?.target}, facts target is ${facts.goal.target}`);

        const factsMovements = new Map((facts.movements ?? []).map((m) => [m.metric, m.value]));
        for (const d of overlay.drivers) {
          expect(factsMovements.has(d.id), `overlay driver ${d.id} is not in FACTS movements`);
          const expected = factsMovements.get(d.id);
          const drift = Math.abs((d.raw ?? 0) - (expected ?? 0));
          expect(
            d.raw === expected || drift < 0.01,
            `overlay driver ${d.id} is ${d.raw}, facts movement is ${expected}`,
          );
        }

        const factsGuardrails = new Map((facts.guardrails ?? []).map((g) => [g.name, g.value]));
        for (const g of overlay.guardrails) {
          expect(factsGuardrails.has(g.id), `overlay guardrail ${g.id} is not in FACTS guardrails`);
          const expected = factsGuardrails.get(g.id);
          const drift = Math.abs((g.raw ?? 0) - (expected ?? 0));
          expect(
            g.raw === expected || drift < 0.01,
            `overlay guardrail ${g.id} is ${g.raw}, facts guardrail is ${expected}`,
          );
        }

        ok(
          "overlay chrome matches FACTS period",
          `${facts.period.current}: goal ${overlay.goal?.raw}, ${overlay.drivers.length} mover(s), ${overlay.guardrails.length} guardrail(s)`,
        );
      } catch (error) {
        bad("overlay chrome matches FACTS period", error.message);
      }

      // variance_flagged was a hardcoded `false` for as long as this file did
      // not exist. A bare false is indistinguishable from "checked and tight",
      // which is exactly what the facts schema warns against — so it must be
      // either grounded in a spread reading, or explained by a gap.
      try {
        const goal = facts.goal ?? {};
        if (goal.variance_flagged === true) {
          expect(goal.spread, "variance_flagged is true but goal.spread carries no reading to justify it");
          expect(goal.spread.basis, "goal.spread states no basis");
          ok("variance_flagged is grounded", `${goal.spread.level} · cov ${Number(goal.spread.coefficient_of_variation).toFixed(3)}`);
        } else {
          expect(
            facts.gaps.some((g) => /variance_flagged/.test(g)),
            "variance_flagged is false and no gap says whether the spread was measured — a bare false reads as 'checked and tight'",
          );
          ok("variance_flagged false is explained", "gap present");
        }
      } catch (error) {
        bad("variance_flagged is grounded", error.message);
      }

      // An unknown outlier verdict must never be readable as "no outlier".
      try {
        const unknown = (facts.concentration ?? []).filter((c) => c.outlier === null);
        if (unknown.length > 0) {
          expect(
            facts.gaps.some((g) => /outlier/i.test(g)),
            `${unknown.length} concentration row(s) carry outlier:null with no gap explaining it`,
          );
          ok("unknown outlier verdicts are explained", `${unknown.length} row(s), gap present`);
        } else if ((facts.concentration ?? []).length) {
          ok("outlier verdicts resolved", `${facts.concentration.length} row(s)`);
        }
      } catch (error) {
        bad("unknown outlier verdicts are explained", error.message);
      }

      // `coming` reads velocity[<lead mover>].verdict. If the lead mover has no
      // velocity entry the slot goes quiet, and a quiet slot must never be the
      // silent kind — either the verdict is there or a gap says why not.
      try {
        const lead = (facts.movements ?? [])[0]?.metric;
        if (lead) {
          const v = (facts.velocity ?? {})[lead];
          if (v) {
            expect(v.verdict, `velocity[${lead}] carries no verdict`);
            expect(v.basis, `velocity[${lead}] states no basis`);
            // `adverse` must be decided here, not by the skill — leaving that
            // join to the model made `coming` flip between directional and none
            // on identical facts.
            expect(
              v.adverse === true || v.adverse === false || v.adverse === null,
              `velocity[${lead}].adverse is ${JSON.stringify(v.adverse)} — must be true, false, or null`,
            );
            if (v.adverse === null) {
              expect(
                v.verdict === null || !v.desired_direction,
                `velocity[${lead}].adverse is null but both verdict (${v.verdict}) and desired_direction (${v.desired_direction}) are known — it should have been decided`,
              );
            }
            ok(
              "lead mover velocity is decided",
              `${lead}: ${v.verdict} vs wants ${v.desired_direction} → adverse ${v.adverse} (${v.confidence})`,
            );
          } else {
            expect(
              facts.gaps.some((g) => /velocity/i.test(g)),
              `no velocity for lead mover ${lead} and no gap explaining it — \`coming\` will go quiet with no reason`,
            );
            ok("missing velocity is explained", "gap present");
          }
        }
      } catch (error) {
        bad("lead mover has a velocity verdict", error.message);
      }

      // Every gap must say something. An empty gap renders as an unexplained
      // blank slot, which is the one thing this app promises never to do.
      try {
        expect(
          facts.gaps.every((g) => typeof g === "string" && g.length > 20),
          "a gap is empty or too short to explain itself",
        );
        ok("every gap explains itself", `${facts.gaps.length} gap(s)`);
      } catch (error) {
        bad("every gap explains itself", error.message);
      }
    }
  }
}

// ── summary ───────────────────────────────────────────────────────────────

console.log(
  `\n${failures === 0 ? green(`${passes} passed`) : red(`${passes} passed, ${failures} failed`)}\n`,
);
process.exit(failures === 0 ? 0 : 1);
