#!/usr/bin/env node

// Revenue end-to-end, through the agent routes a browser actually calls.
//
// check-wiring.mjs proves the boundary and the figures are right. This proves
// the whole path renders: runAgent → planner → tools → recipe → judgment →
// validator, for both the surface and the investigation that follows from it.
//
//   npm run dev                       # in another shell
//   node tools/smoke-revenue.mjs
//   node tools/smoke-revenue.mjs --base http://localhost:3001
//
// Exit codes: 0 pass · 1 a real failure · 2 could not test (model unreachable).
// Treat 2 as "retry", never as a regression.
//
// On empty slots — `act` is expected to be empty and is asserted as
// empty-WITH-a-stated-reason, not as a failure: DcgConfig has no act_rules
// field and the per-entity risk signals that would fill it come from the ML
// layer, which is out of scope. `coming` is NOT in that category — it reads
// velocity[<lead mover>] and surfaces a directional read with no ML at all, so
// a quiet `coming` must still be explained. An empty slot is fine; an empty
// slot that does not say why is not.

const argBase = process.argv.indexOf("--base");
const BASE =
  (argBase > -1 ? process.argv[argBase + 1] : null) ??
  process.env.SMOKE_BASE ??
  "http://localhost:3000";

const dim = (s) => `\x1b[2m${s}\x1b[0m`;
const red = (s) => `\x1b[31m${s}\x1b[0m`;
const green = (s) => `\x1b[32m${s}\x1b[0m`;
const yellow = (s) => `\x1b[33m${s}\x1b[0m`;
const bold = (s) => `\x1b[1m${s}\x1b[0m`;

let failures = 0;
let passes = 0;

const ok = (name, detail) => {
  passes += 1;
  console.log(`  ${green("✓")} ${name}${detail ? dim(`  ${detail}`) : ""}`);
};

const bad = (name, why) => {
  failures += 1;
  console.log(`  ${red("✗")} ${name}`);
  console.log(`      ${red(why)}`);
};

function assert(name, condition, why, detail) {
  if (condition) ok(name, detail);
  else bad(name, why);
}

const section = (title) => console.log(bold(`\n${title}`));

async function post(path, body) {
  const response = await fetch(`${BASE}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  return { status: response.status, body: await response.json().catch(() => null) };
}

async function get(path) {
  const response = await fetch(`${BASE}${path}`);
  return { status: response.status, body: await response.json().catch(() => null) };
}

// ── reachability ──────────────────────────────────────────────────────────

section(`server ${dim(BASE)}`);

try {
  const probe = await fetch(`${BASE}/api/catalog`);
  assert("server reachable", probe.ok, `GET /api/catalog answered ${probe.status}`, `catalog ${probe.status}`);
} catch (error) {
  console.error(red(`\n  cannot reach ${BASE} — ${error.message}`));
  console.error(dim("  start it with `npm run dev`, or pass --base\n"));
  process.exit(1);
}

// ── surface ───────────────────────────────────────────────────────────────

section("surface");

const surface = await get("/api/agents/surface?w=revenue");

if (surface.status !== 200 || !surface.body) {
  bad("GET /api/agents/surface?w=revenue", `answered ${surface.status}`);
  console.log(`\n${red(`${passes} passed, ${failures} failed`)}\n`);
  process.exit(1);
}

const s = surface.body;

// An unreachable model is not a regression, and must not be reported as one.
// A single provider hiccup used to surface as eleven failures — every judgment
// assertion failing for one upstream cause — which is indistinguishable from
// the app being broken. Exit 2 means "could not test", not "test failed".
function infraFailure(body) {
  const codes = [
    body?._agent?.error_code,
    ...((body?.verdict?.errors ?? []).map((e) => e.code)),
  ].filter(Boolean);
  if (codes.includes("setup_error")) return "the judgment model was unreachable";
  const text = `${body?.error ?? ""} ${(body?.verdict?.errors ?? []).map((e) => e.message).join(" ")}`;
  if (/could not be reached|rate limit|429|502|503|timed out|ECONNRESET/i.test(text)) {
    return text.trim().slice(0, 200);
  }
  return null;
}

const infra = infraFailure(s);
if (infra) {
  console.log(`  ${yellow("!")} ${bold("cannot test — infrastructure, not the app")}`);
  console.log(`      ${yellow(infra)}`);
  console.log(
    dim(
      "\n  The facts layer is checked below; every judgment assertion is SKIPPED because\n" +
        "  there is no judgment to assert on. Re-run when the model is reachable.\n" +
        "  npm run check covers the whole backend boundary without needing a model.\n",
    ),
  );
  // Still prove the deterministic half — facts do not need a model.
  const f = s.facts;
  if (f?.period?.current) {
    ok("facts still assembled", `period ${f.period.prior} → ${f.period.current}, ${f.gaps?.length ?? 0} gap(s)`);
  } else {
    bad("facts still assembled", "no facts either — this is more than a model outage");
  }
  console.log(`\n${yellow(`${passes} passed, ${failures} failed, judgment skipped`)}\n`);
  process.exit(failures === 0 ? 2 : 1);
}

assert("surface answers 200", true, "", `attempt ${s.attempts ?? "?"}`);
assert(
  "agent reports success",
  s._agent?.success === true,
  `_agent.success is ${s._agent?.success}, error_code ${s._agent?.error_code}`,
  s._agent?.trace_id ? `trace ${String(s._agent.trace_id).slice(0, 24)}…` : undefined,
);
assert("renderable", s.renderable === true, `renderable is ${s.renderable} — ${s.error ?? "no reason given"}`);
assert(
  "validator found no errors",
  Array.isArray(s.verdict?.errors) && s.verdict.errors.length === 0,
  `verdict.errors: ${JSON.stringify(s.verdict?.errors)}`,
  `${s.verdict?.warnings?.length ?? 0} warning(s)`,
);
assert("bound to a context graph", Boolean(s.contextGraphId), "no contextGraphId on the response", s.contextGraphId);
assert("workflow is revenue", s.workflow === "revenue", `workflow is ${s.workflow}`);

const EXPECTED_ORDER = ["goal", "operation", "coming", "act", "flag"];
assert(
  "renderOrder intact",
  Array.isArray(s.renderOrder) && EXPECTED_ORDER.every((k) => s.renderOrder.includes(k)),
  `renderOrder is ${JSON.stringify(s.renderOrder)}, expected to contain ${JSON.stringify(EXPECTED_ORDER)}`,
  (s.renderOrder ?? []).join(" → "),
);

// Every slot must cite where it came from. A slot with no basis is a slot that
// cannot be traced back to a figure, which is the whole contract of the app.
for (const slot of EXPECTED_ORDER) {
  const value = s.judgment?.[slot];
  if (!value) {
    bad(`slot ${slot} present`, `judgment has no "${slot}"`);
    continue;
  }
  const basis = value.basis;
  assert(
    `slot ${slot} cites a basis`,
    Array.isArray(basis) && basis.length > 0,
    `judgment.${slot}.basis is ${JSON.stringify(basis)}`,
    Array.isArray(basis) ? `${basis.length} source(s)` : undefined,
  );
}

// ── facts the surface rendered from ───────────────────────────────────────

section("facts behind the surface");

const facts = s.facts;

if (!facts) {
  bad("facts attached", "the response carries no facts, so nothing can be traced");
} else {
  const graphTo = String(facts.period?.current ?? "");
  assert("period declared", Boolean(graphTo), "facts.period.current is empty", JSON.stringify(facts.period));

  // The period bug: the window spans six months and "current" used to be its
  // FIRST one, compared against a single prior period.
  const movers = facts.movements ?? [];
  for (const mover of movers) {
    if (mover.value === null || !mover.prior_value) continue;
    const ratio = Math.abs(mover.value) / Math.abs(mover.prior_value);
    assert(
      `${mover.name} is not a window aggregate`,
      ratio < 4,
      `value ${mover.value} is ${ratio.toFixed(1)}× its prior ${mover.prior_value} — that is the shape of a multi-period total compared against one period`,
      `${mover.value} vs ${mover.prior_value}`,
    );
  }

  assert(
    "every gap explains itself",
    Array.isArray(facts.gaps) && facts.gaps.every((g) => typeof g === "string" && g.length > 20),
    "a gap is empty or too short to be an explanation",
    `${facts.gaps?.length ?? 0} gap(s)`,
  );
}

// ── permanently empty slots ───────────────────────────────────────────────
//
// These are not failures and must never be reported as such. The backend
// cannot store what would fill them. What IS asserted is that each one says so.

section("expected-empty slots");

const gapsText = (facts?.gaps ?? []).join(" ").toLowerCase();

const act = s.judgment?.act;
const actEmpty = Array.isArray(act?.ranked) && act.ranked.length === 0;
if (actEmpty) {
  assert(
    "act is empty AND explained",
    /act_rules|act_candidates/.test(gapsText),
    "act.ranked is empty but no gap mentions act_rules or act_candidates — it will render blank with no reason",
    "empty by design (no act_rules field on DcgConfig)",
  );
} else {
  ok("act is populated", `${act?.ranked?.length ?? 0} row(s) — act_rules landed, so the "under development" copy in ActList and derive.ts should come out`);
}

const coming = s.judgment?.coming;
if (coming?.surface === false) {
  assert(
    "coming is quiet AND explained",
    /leading/.test(gapsText),
    "coming.surface is false but no gap mentions leading — it will render blank with no reason",
    "quiet by design (no leading_metrics field on DcgConfig)",
  );
} else {
  ok("coming surfaces something", `mode ${coming?.mode}${coming?.mode === "predictive" ? " — predictive, so a leading signal is now declared" : " — directional, grounded in velocity[]"}`);
}

// ── deepen ────────────────────────────────────────────────────────────────
//
// The investigation must reason over the SAME period as the surface. These two
// disagreeing is exactly how the period bug showed itself.

section("deepen");

const deepen = await post("/api/agents/deepen", {
  workflow: "revenue",
  slot: "operation",
  contextGraphId: s.contextGraphId,
  facts: s.facts,
});

if (deepen.status !== 200 || !deepen.body) {
  bad("POST /api/agents/deepen", `answered ${deepen.status} — ${deepen.body?.error ?? "no body"}`);
} else {
  const d = deepen.body;
  assert("deepen answers 200", true, "");
  assert("deepen renderable", d.renderable === true, `renderable is ${d.renderable} — ${d.error ?? "no reason"}`);
  assert(
    "deepen validator found no errors",
    Array.isArray(d.verdict?.errors) && d.verdict.errors.length === 0,
    `verdict.errors: ${JSON.stringify(d.verdict?.errors)}`,
  );
  assert(
    "deepen states a theory with a basis",
    Boolean(d.judgment?.theory?.claim) && (d.judgment.theory.basis ?? []).length > 0,
    "theory has no claim or no basis",
    d.judgment?.theory?.confidence ? `confidence ${d.judgment.theory.confidence}` : undefined,
  );

  // Both sides must be talking about the same period.
  const period = String(s.facts?.period?.current ?? "");
  const prior = String(s.facts?.period?.prior ?? "");
  const nameOf = (iso) =>
    iso ? new Date(`${iso}-01T00:00:00Z`).toLocaleString("en-US", { month: "long", timeZone: "UTC" }) : null;
  const monthName = nameOf(period);
  // The facts declare a prior period, and the recipe asks deepen to explain a
  // movement — so naming the prior month is the reasoning working, not drifting.
  // Only a period the facts never mention is the bug this guards against.
  const allowedIso = [period, prior].filter(Boolean);
  const allowedMonths = allowedIso.map(nameOf).filter(Boolean);
  const text = `${d.judgment?.theory?.claim ?? ""} ${d.judgment?.theory?.mechanism ?? ""}`;
  if (monthName) {
    // The bug this guards against is deepen reasoning over a DIFFERENT period
    // than the surface — it once said "December to 2,162" while the surface said
    // 7,258. So: any period it names must be one the facts declare — the current
    // period or the prior it is compared against. Naming none is fine;
    // "no cause can be established from the available probes" is an honest
    // answer and has no reason to mention a month.
    const MONTHS = [
      "January", "February", "March", "April", "May", "June",
      "July", "August", "September", "October", "November", "December",
    ];
    const named = MONTHS.filter((m) => new RegExp(`\\b${m}\\b`).test(text));
    const isoNamed = [...text.matchAll(/\b(20\d{2}-\d{2})\b/g)].map((m) => m[1]);
    const wrongMonth = named.filter((m) => !allowedMonths.includes(m));
    const wrongIso = isoNamed.filter((p) => !allowedIso.includes(p));

    if (named.length === 0 && isoNamed.length === 0) {
      ok("deepen names no period other than the surface's", "names none — acceptable");
    } else {
      assert(
        "deepen names no period other than the surface's",
        wrongMonth.length === 0 && wrongIso.length === 0,
        `surface's window is ${allowedIso.join(" → ")} (${allowedMonths.join(", ")}) but deepen's theory names ${[...wrongMonth, ...wrongIso].join(", ")}: "${text.slice(0, 200)}"`,
        `stays within ${allowedMonths.join(" / ")}`,
      );
    }
  }
}

// ── determinism ───────────────────────────────────────────────────────────
//
// Two runs must agree on the figures. The gate for this phase was "passes
// twice in a row" — a surface that reorders or re-reads differently between
// runs is not something you can baseline.

section("second run agrees");

const again = await get("/api/agents/surface?w=revenue");

if (again.status !== 200 || !again.body?.facts) {
  bad(
    "second surface run",
    again.status !== 200
      ? `answered ${again.status}`
      : `answered 200 but carried no facts — renderable:${again.body?.renderable}, error:${again.body?.error ?? "none"}, agent_error:${again.body?._agent?.error_code ?? "none"}`,
  );
} else {
  const a = s.facts;
  const b = again.body.facts;
  assert(
    "period stable across runs",
    a.period?.current === b.period?.current,
    `run 1 ${a.period?.current}, run 2 ${b.period?.current}`,
    b.period?.current,
  );
  assert(
    "goal figure stable across runs",
    a.goal?.value === b.goal?.value,
    `run 1 ${a.goal?.value}, run 2 ${b.goal?.value}`,
    String(b.goal?.value),
  );
  const mismatched = (a.movements ?? []).filter((m, i) => m.value !== (b.movements ?? [])[i]?.value);
  assert(
    "movement figures stable across runs",
    mismatched.length === 0,
    `differ between runs: ${mismatched.map((m) => m.name).join(", ")}`,
    `${a.movements?.length ?? 0} mover(s)`,
  );
  assert(
    "second run renderable",
    again.body.renderable === true,
    // renderable goes false when the validator rejected the judgment after every
    // retry, or the judgment model could not be reached. Say which — "renderable
    // is false" on its own sends you looking in the wrong place.
    `renderable is ${again.body.renderable} — ${again.body.error ?? "no reason given"}; verdict.errors: ${JSON.stringify(again.body.verdict?.errors ?? null)}`,
  );
}

// ── summary ───────────────────────────────────────────────────────────────

if (failures === 0) {
  console.log(`\n${green(`${passes} passed`)} ${dim("— revenue renders end to end")}\n`);
} else {
  console.log(`\n${red(`${passes} passed, ${failures} failed`)}\n`);
}
process.exit(failures === 0 ? 0 : 1);
