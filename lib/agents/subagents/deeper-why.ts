
import { generateText } from "ai";

import { isFailure, runInsight } from "../../context/client.ts";
import { judgmentModel } from "../model.ts";
import { register, type Specialist, type SpecialistInput } from "../specialists.ts";
import type { Facts, Probe, SpawnScope } from "../types.ts";


interface ProbeSpec {
  name: string;
  intent: string;
  run: (scope: SpawnScope, metric: string, dimension: string) => Promise<Probe>;
}

function monthsBack(iso: string, n: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() - n);
  return d.toISOString().slice(0, 10);
}


async function insightProbe(
  name: string,
  intent: string,
  q: Parameters<typeof runInsight>[0],
): Promise<Probe> {
  const result = await runInsight(q);
  if (isFailure(result)) {
    return {
      name,
      intent,
      insightType: q.insight_type,
      metric: q.metric,
      dimension: q.dimensions?.[0],
      rows: null,
      error: result.error,
    } as Probe & { name: string };
  }
  const rows = Array.isArray((result as { data?: unknown }).data)
    ? ((result as { data: unknown[] }).data)
    : [];
  return {
    name,
    intent,
    insightType: q.insight_type,
    metric: q.metric,
    dimension: q.dimensions?.[0],
    rows,
  } as Probe & { name: string };
}


const OPENING: ProbeSpec[] = [
  {
    name: "by_segment",
    intent: "Which members of the slice carry the movement, and by how much",
    run: (scope, metric, dimension) =>
      insightProbe("by_segment", "Which members of the slice carry the movement", {
        insight_type: "contributor",
        metric,
        dimensions: [dimension],
        from_time: scope.period.fromtime,
        to_time: scope.period.totime,
        timegrain: scope.period.grain,
      }),
  },
  {
    name: "trend",
    intent: "Whether this is a step change or the continuation of a slope",
    run: (scope, metric) =>
      insightProbe("trend", "Whether this is a step change or a continuing slope", {
        insight_type: "trend",
        metric,
        from_time: monthsBack(scope.period.fromtime, 6),
        to_time: scope.period.totime,
        timegrain: scope.period.grain,
      }),
  },
  {
    name: "outliers",
    intent: "Whether any member is behaving unlike the rest of the slice",
    run: (scope, metric, dimension) =>
      insightProbe("outliers", "Whether any member is behaving unlike the rest", {
        insight_type: "outliers",
        metric,
        dimensions: [dimension],
        from_time: scope.period.fromtime,
        to_time: scope.period.totime,
        timegrain: scope.period.grain,
      }),
  },
];


const CONFIRMING: ProbeSpec[] = [
  {
    name: "prior_period",
    intent: "Whether the same concentration was there last period — new or chronic",
    run: (scope, metric, dimension) =>
      insightProbe("prior_period", "Whether the same concentration was there last period", {
        insight_type: "contributor",
        metric,
        dimensions: [dimension],
        from_time: monthsBack(scope.period.fromtime, 1),
        to_time: monthsBack(scope.period.totime, 1),
        timegrain: scope.period.grain,
      }),
  },
  {
    name: "variance",
    intent: "Whether the movement is spread across the segment or sits in a few members",
    run: (scope, metric, dimension) =>
      insightProbe("variance", "Whether it is spread across the segment or sits in a few", {
        insight_type: "variance",
        metric,
        dimensions: [dimension],
        from_time: scope.period.fromtime,
        to_time: scope.period.totime,
        timegrain: scope.period.grain,
      }),
  },
  {
    name: "control_chart",
    intent: "Whether this period sits outside the metric's own normal range",
    run: (scope, metric) =>
      insightProbe("control_chart", "Whether this period is outside the normal range", {
        insight_type: "xmr",
        metric,
        from_time: monthsBack(scope.period.fromtime, 11),
        to_time: scope.period.totime,
        timegrain: scope.period.grain,
      }),
  },
  {
    name: "top_mover",
    intent: "Which member deviates most from its OWN baseline, not from the others",
    run: (scope, metric, dimension) =>
      insightProbe("top_mover", "Which member deviates most from its own baseline", {
        insight_type: "outliers",
        metric,
        dimensions: [dimension],
        from_time: scope.period.fromtime,
        to_time: scope.period.totime,
        timegrain: scope.period.grain,
      }),
  },
];


async function chooseTest(
  scope: SpawnScope,
  probes: Probe[],
): Promise<{ probe: ProbeSpec; why: string }> {
  const menu = CONFIRMING.map((c) => `- ${c.name}: ${c.intent}`).join("\n");
  const evidence = probes
    .map((p) => `- ${(p as Probe & { name: string }).name}: ${p.rows === null ? `FAILED (${p.error})` : `${p.rows.length} row(s)`}`)
    .join("\n");

  const fallback = { probe: CONFIRMING[0], why: "the default test: is this new or chronic" };

  try {
    const { text } = await generateText({
      model: judgmentModel(),
      system:
        "You choose which single follow-up query would best TEST a causal theory. " +
        "You do not state the theory and you do not analyse. Reply with JSON only.",
      prompt: [
        `Question being investigated: ${scope.question}`,
        scope.focus ? `Narrowed to: ${scope.focus.dimension} = ${scope.focus.member}` : "",
        "",
        "Evidence already gathered:",
        evidence,
        "",
        "Available tests — pick exactly one:",
        menu,
        "",
        'Reply with only: {"probe": "<name>", "why": "<one clause>"}',
      ]
        .filter(Boolean)
        .join("\n"),
    });

    const match = /"probe"\s*:\s*"([a-z_]+)"/.exec(text ?? "");
    const why = /"why"\s*:\s*"([^"]*)"/.exec(text ?? "")?.[1] ?? "";
    const chosen = CONFIRMING.find((c) => c.name === match?.[1]);
    return chosen ? { probe: chosen, why } : fallback;
  } catch {
    return fallback;
  }
}


export const deeperWhySpecialist: Specialist = {
  name: "deeper-why",
  thickness: "thick",
  purpose: "Why the flagged figure moved, tested against a probe",

  async assemble({ scope, metric, dimension }: SpecialistInput) {
    const opening = await Promise.all(OPENING.map((p) => p.run(scope, metric, dimension)));

    const { probe: test, why } = await chooseTest(scope, opening);

    const confirming = await test.run(scope, metric, dimension);
    const probes: Probe[] = [
      ...opening,
      { ...confirming, intent: `${confirming.intent} — chosen to test the theory: ${why}` },
    ];

    const facts: Facts = {
      workflow: scope.workflow,
      shape: "investigation",
      scope: {
        question: scope.question,
        slot: scope.slot,
        focus: scope.focus ?? null,
        metric,
        dimension,
      },
      period: scope.period,
      probes,
      gaps: probes
        .filter((p) => p.rows === null)
        .map((p) => `probe "${p.name}" failed — ${p.error ?? "no reason given"}`),
      confirming_probe: (confirming as Probe & { name: string }).name,
    };

    return { facts, probes };
  },

  brief({ scope, metric, dimension }, facts) {
    return [
      "## SCOPE — what you were spawned to open",
      `Question: ${scope.question}`,
      scope.focus ? `Narrowed to: ${scope.focus.dimension} = ${scope.focus.member}` : "",
      `Metric under investigation: ${metric}, sliced by ${dimension}.`,
      `The confirming probe run after the theory was "${String((facts as Record<string, unknown>).confirming_probe)}".`,
    ]
      .filter(Boolean)
      .join("\n");
  },
};

register(deeperWhySpecialist);
