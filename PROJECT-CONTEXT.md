# Arka Sandbox — full project context

> **Purpose of this file.** Everything an agent needs to work in this repo without
> re-deriving it. Written to be read start-to-finish once, then grepped. Where a
> claim is a design *rule* it says so; where something is broken or unbuilt it says
> that too, because the gaps are the part most likely to be papered over.
>
> Last verified against the tree on **2026-08-19**, branch `context-intelligence-rewire`.

---

## 1. What this is

Arka is a **decision-intelligence product for operators**: an Atlas (the map of
workflows), an **Operating Surface** (where a workflow stands right now), and
**threads** for reading what moved and what needs you.

This repo is the **sandbox** — the clickable prototype, rewired to read a real
business through the Context Intelligence stack, plus an agent tier built on top.

Two rules govern everything and explain most of the code:

1. **Data comes from the semantic layer, never from raw data.** The app never
   queries ClickHouse. It asks the intelligence layer, which owns the metric
   definitions.
2. **There is no sample data.** Every figure, metric name, funnel stage and
   question on screen comes from the model. Anything the model cannot answer
   renders **empty with the reason attached** — never a plausible-looking
   placeholder.

The product is called **Arka**. The original single-file prototype called it
**Vedha**; that file is design-of-record only and nothing builds from it.

---

## 2. The stack, end to end

```
Arka (Next.js)  ──►  context_intelligence_mcp  ──►  Context-Intelligence  ──►  ClickHouse
  :3000                REST mirror :8083            FastAPI :8090              b2b_new
                       (MCP protocol :8011)         (Docker)
```

| repo | path on this machine | role |
|---|---|---|
| Arka-Sandbox | `/Users/apple/DataActions/Arka-Sandbox` | this repo |
| context_intelligence_mcp | `/Users/apple/DataActions/context_intelligence_mcp` | REST mirror + MCP server |
| Context-Intelligence | `/Users/apple/DataActions/Context-Intelligence` | the backend (semantic layer, atoms, graphs, skills) |

**`context_intelligence_mcp` is the only backend in scope.** There is a second,
older hosted service called `da_mcp` — a different generation of the same idea.
**Do not use it, do not read from it, do not cite it.** If a tool named
`mcp__da_mcp__*` is available in your environment, it is out of scope.

### Backend layers (inside Context-Intelligence)

```
ClickHouse
  └─ semantic YAML          metric definitions
       └─ query layer       loader → sql_builder → executor
            └─ metric engine
                 └─ context graph          the "decision scope": goal, drivers,
                 │                          guardrails, dimensions, cadence, window
                 └─ atomic insight library  28 atoms over 12 insight_types
                      └─ MCP consumption layer   31 REST routes
```

A **context graph** is the unit of modelling. It is what Arka calls a workflow's
*model*: goal metric, driver metrics, guardrails, dimensions, cadence, window.

### Bringing the stack up

```bash
# 1. the backend (Docker via colima)
colima start
cd ~/DataActions/Context-Intelligence && ./run.sh          # :8090
docker start ci_postgres                                    # ← see gotcha below

# 2. the mirror
cd ~/DataActions/context_intelligence_mcp && uvicorn main:app --port 8083

# 3. the app
cd ~/DataActions/Arka-Sandbox && npm run dev
```

**Gotcha that will bite you.** `context_intelligence_app` has
`--restart unless-stopped`; **`ci_postgres` has no restart policy**. After any
Colima restart the app comes back and the store does not, and the failure
surfaces as a **500 from the mirror** reading
`All connection attempts failed` — i.e. from the wrong layer entirely. Diagnose
downward: `:8083` up → `:8090` down → docker → colima.

---

## 3. How data reaches the frontend

### The read path

`lib/context/client.ts` is the single HTTP boundary. Every route is typed, every
failure is **returned as data** (`ApiFailure`), never thrown. Key exports:

| function | route |
|---|---|
| `listDecisions()` | `GET /context/decisions` |
| `getDecision(id)` | `GET /context/decisions/{id}` |
| `listAltitudes()` | `GET /altitudes` |
| `listAltitudeWorkflows(id)` | `GET /altitudes/{id}/workflows` |
| `listWorkspaces()` | `GET /workspaces` |
| `getWorkspace(id)` | `GET /workspaces/{id}` |
| `listMetrics()` | `GET /metrics` |
| `getMetricDefinition(name)` | `GET /metrics/{name}/definition` |
| `createMetric(metric)` | `POST /metrics` |
| `deleteMetric(name)` | `DELETE /metrics/{name}` |
| `metricDimensions(m)` | `GET /metrics/{m}/dimensions` |
| `metricGrains(m)` | `GET /metrics/{m}/grains` |
| `dimensionValues(d)` | `GET /dimensions/{d}/values` |
| `listEntities()` | `GET /entities` |
| `getEntity(name)` | `GET /entities/{name}` |
| `createEntity(entity)` | `POST /entities` |
| `deleteEntity(name)` | `DELETE /entities/{name}` |
| `listActivities()` | `GET /activities` |
| `getActivity(name)` | `GET /activities/{name}` |
| `createActivity(activity)` | `POST /activities` |
| `deleteActivity(name)` | `DELETE /activities/{name}` |
| `runInsight(q)` | `POST /metrics/query` |
| `listAtomicInsights()` | `GET /atomic-insights` |
| `getAtomicInsight(id)` | `GET /atomic-insights/{id}` |
| `queryAtom(id, q)` | `POST /atomic-insights/{id}/query` |
| `materializeAtom(id, q)` | `POST /atomic-insights/{id}/materialize` |
| `listAtomInstances(id)` | `GET /atomic-insight-instances` |
| `getAtomInstance(id)` | `GET /atomic-insight-instances/{id}` |
| `deleteAtomInstance(id)` | `DELETE /atomic-insight-instances/{id}` |
| `listSkills()` | `GET /skills` |
| `getSkill(name)` | `GET /skills/{name}` |
| `runSkill(name, ...)` | `POST /skills/{name}/run` |

**Format is JSON throughout.** No GraphQL, no protobuf, no streaming except the
eve assistant's own SSE.

`isFailure(value)` is the discriminator. Screens branch on it and render the
stated reason.

### Timeouts (env-tunable)

| env | default | why |
|---|---|---|
| `CONTEXT_MCP_TIMEOUT_MS` | 30000 | metadata reads |
| `CONTEXT_SKILL_TIMEOUT_MS` | 120000 | a skill run is one warehouse query per step |
| `CONTEXT_MCP_RETRIES` | 1 | **transport failures only — never HTTP ones** |

### FACTS — the assembled shape

`lib/facts/revenue.ts` turns a context graph into the **FACTS** object every
judgment is made against. This is the single most important data structure in the
repo. Recorded fixture: `lab/fixtures/revenue/2025-06.facts.json`.

```
workflow                    str
shape                       str            "bridge"
period      { current, prior, grain }
goal        { metric, value, unit, target, prior, variance_flagged }
guardrails  [{ name, value, unit, threshold, direction, status,
               status_basis, prior, vs_prior }]
movements   [{ name, metric, kind, value, prior_value, by_segment }]
base_by_segment            { <member>: share }
base_by_segment_absolute   { <member>: value }
concentration [{ movement, segment, share_of_mover, ... }]
trend        { mrr: [...], new_mrr: [...], expanded_mrr: [...],
               contracted_mrr: [...], churned_mrr: [...],
               nrr: [...], grr: [...], burn_multiple: [...] }
leading                    null | {...}
act_candidates             []
gaps                       [str]   ← what could NOT be filled, and why
_source                    provenance
```

`gaps` is load-bearing, not decoration. It is how the system says "this is
missing and here is why" instead of inventing. Example from the live fixture:

> `guardrails[].status is null for all 3 guardrails: no target/threshold is
> authored on the graph, so no breach verdict exists and the skill's tone rule has
> no severity input.`

---

## 4. The agent tier

**Two unrelated things in this repo are called "agent."** Conflating them is the
main way to misread the codebase.

### 4a. The judgment tier (the main architecture)

Designed by Raj (PM). Hierarchy:

```
Atlas                    the top orchestrator — DOES NOT EXIST YET
  └─ workflow agent      "department head" — one per workflow
       └─ specialists    thread sub-agents
            └─ shared deterministic services
               (model registry · query engine · recipe library · renderer · validator)
```

#### The invariant everything protects

> **figures ← FACTS · structure ← RECIPE · words ← JUDGMENT**

**The AI never produces a number and never changes structure.** It is asked only
which movement is the story, whether a concentration is unusual, and which single
thing deserves the flag. That is why a small cheap model suffices — it is not
computing anything.

#### An agent = an AI worker + 4 bolt-ons

| bolt-on | file | job |
|---|---|---|
| **Skill** | `lab/skills/*.SKILL.md` | how to judge — *never what to conclude* |
| **Recipe** | `lab/recipes/*.recipe.json` | the locked template: slots, atoms, order |
| **Tools** | `lib/context/client.ts` | the query engine |
| **Validator** | `lib/lab/validate.ts` | rejects before render — does not warn |

#### Files

```
lib/agents/
  workflow-agent.ts   the department head — orchestrator, ~290 lines
  specialists.ts      registry + spawn()
  subagents/
    review.ts         thin
    focus.ts          thin
    deeper-why.ts     thick
  worker.ts           THE ONLY PLACE A MODEL FORMS A JUDGMENT
  library.ts          loads SKILL + RECIPE as an inseparable pair
  render.ts           pure plating — no AI, no eval
  model.ts            the one place a provider is named
  types.ts
```

#### The thin path — `openSurface(workflow)`

Four steps, **three with no AI in them**:

1. **Model** — `loadWorkflowGraph()` pulls the context graph *per request*, not
   cached, so re-finalizing a graph on the backend changes what the agent knows on
   the next tap rather than a redeploy later.
2. **Facts** — `assembleRevenueFacts(graph)`. Code that is forbidden from filling
   a gap.
3. **Frame** — `loadRecipePair(surfaceSkill)`.
4. **Judgment** — `runWorker({pair, facts})`, then the Validator decides whether
   any of it renders.

Never throws. Every failure a screen must render differently — no graph, no
service, no model, rejected judgment — comes back as data.

#### Adding a workflow should be a row, not a refactor

The only workflow-specific thing in `workflow-agent.ts` is `BINDINGS`:

```ts
const BINDINGS: Partial<Record<Workflow, Binding>> = {
  revenue: { surfaceSkill: "revenue-surface", assemble: assembleRevenueFacts },
};
```

A new workflow = one entry + a fact assembler. **Protect this property.**
Activation is deliberately absent rather than stubbed: its graph is real, but a
department head for a workflow with no screen behind it is exactly the kind of
confidently-wrong surface this codebase refuses to draw.

#### Routing a tap

`ROUTES` is a table, not an `if`, because routing *is* the department head's job:

| slot | specialist | thickness |
|---|---|---|
| `flag` · `operation` · `goal` · `coming` | `deeper-why` | **thick** |
| `period` | `review` | thin |
| `member` | `focus` | thin |
| `act` | *null — deliberately unrouted* | — |

**One override rule:** `routeFor(slot, focus)` — *naming a member wins over the
slot.* Pointing at "Mid-market" in the movement block is a question about
Mid-market, not the movement. Get it backwards and every segment click becomes a
minute-long investigation.

`act` is unrouted because acting on a named entity is a different kind of thread
from reading a number; pointing it at an investigation would produce a causal
analysis of an empty worklist.

#### Thin vs thick

- **thin** (`review`, `focus`) — derives FACTS from the surface FACTS already on
  screen. No probes. Fast.
- **thick** (`deeper-why`) — three phases:
  1. **opening probes**, chosen by *code* from the scope
  2. a **theory** from the model, plus which probe to run next from a **fixed menu**
  3. the **confirming probe**, run *after* the theory — which is what makes it a
     test rather than a story

  The model never picks its own opening probes: it would reach for the one that
  confirms what it already thinks. Measured ~93s blocking on the thick path.

`tapFlag()` does **not** re-run the surface. The client sends the FACTS it is
already looking at, so the thread is about the figure on screen rather than a
freshly recomputed one that may already differ.

#### The worker's prompt, and why it is ordered that way

```
system : SKILL    ~4k tokens · byte-identical for every judgment this specialist makes
user   : RECIPE   ~700 tokens · identical until someone edits the file
user   : FACTS    the only part that varies
```

Stable-first, because **prefix caching only pays for leading bytes two requests
share**. Bundling the recipe with the facts (how it started) pushed 700 stable
tokens behind a varying boundary for no reason.

`extractJson()` brace-matches from the first `{` rather than using a greedy regex
— a judgment legitimately contains nested objects and `.*` swallows a trailing
sentence.

**One retry**, fed the Validator's own findings verbatim
(`slot 'coming' is missing the fill 'mode'`). That is exactly the correction a
small model can act on. A second retry would mostly re-spend the same seconds.

### 4b. The chat assistant (separate, smaller)

`agent/agent.ts` — an **eve** `defineAgent`. Free-form Q&A over the catalog via
tool calls. No skill, no recipe, no validator.

Ten tools in `agent/tools/`:

| tool | does |
|---|---|
| `list_decisions` | every context graph — id, space, goal, cadence, dimensions, drivers |
| `get_decision` | one graph in full, including computed `context_data` |
| `describe_model` | every metric name; for one metric its dimensions and grains |
| `list_atoms` | the atomic insight catalogue + `insight_type`s each answers |
| `query_atom` | compute ONE atomic insight |
| `materialize_atom` | same, but persisted as a retrievable instance |
| `run_insight` | one insight query against the semantic model |
| `list_skills` | declared skills + cadence |
| `run_skill` | a whole declared skill against one graph — six ordered steps |
| `out_of_scope` | optional logging for a refusal already decided in prose |

It shares `model.ts` with the judgment tier **so the two cannot silently drift
onto different backends** — which they would, the first time only one got updated.

**UI note (changed 2026-08-19):** the assistant no longer has its own panel. Its
composer lives inside `DeepenPanel`, and the top-bar 💬 button was removed. There
is now **no way to ask a question without first selecting a block** — that is
intent, not a gap. Every question therefore arrives with a subject, which is what
makes the scope line sent to the agent always true.

---

## 5. The model

**`lib/agents/model.ts` is the only place a provider is named.**

- **Model:** `deepseek/deepseek-v4-flash-0731`
- **Via:** OpenRouter
- **Pinned to:** BaseTen, `allow_fallbacks: false`

### Why the pin is the whole point

Both loops re-send a large fixed prefix every call, so **cache reads — not
headline input price — are what this workload pays for.** Providers differ 5× on
exactly that number while looking near-identical on the rate everyone quotes.
Measured off OpenRouter's endpoint listing 2026-08-19, per million tokens:

| provider | in | out | **cache read** | ctx |
|---|---|---|---|---|
| **BaseTen** | 0.13 | 0.26 | **0.028** | 1.05M |
| Fireworks | 0.14 | 0.28 | 0.028 | 1.05M |
| CoreWeave | 0.13 | 0.28 | 0.070 | 262K |
| Parasail | 0.14 | 0.28 | 0.070 | 1.05M |
| DeepSeek direct | 0.44 | 1.32 | 0.014 | 1.05M |

A silent fallback would mean a run costing 2.5× more on cache reads **with no
signal it happened** — worse than a failed request, because it is invisible. So
fallbacks are off and a BaseTen outage surfaces as an error callers already
report. `usage.include` is on, so the response always names who actually served.

Caveat kept honest: BaseTen's endpoint reported a non-zero status flag in that
listing (OpenRouter's signal for degraded/deprioritised). `AGENT_ALLOW_FALLBACKS=1`
relaxes the pin.

**Temperature 0 on both paths** — a judgment must be reproducible or a criteria
change cannot be attributed to the criteria; an assistant that picks a different
tool for the same question twice cannot be debugged.

`ASSISTANT_CONTEXT_WINDOW` is **131072**, capped far below the model's 1.05M on
purpose: compaction is not the binding constraint on a hosted model, cost is.

### There is no local path

This ran against Ollama until **2026-08-19**; that option was removed deliberately
so there is exactly one backend to reason about. Consequence: **every tool that
forms a judgment now needs `OPENROUTER_API_KEY` and a network.** `npm run bench`
is unaffected — the Validator is pure and never calls a model — so criteria are
still tunable offline; only *generating* a judgment is not.

---

## 6. The recipe library

Four pairs. `lib/agents/library.ts` will only ever hand them out **as a pair** —
one without the other is either a shape with no criteria or criteria with no shape.

| agent | skill | recipe | recipe_id | slots |
|---|---|---|---|---|
| revenue-surface | `lab/skills/revenue-surface.SKILL.md` | `lab/recipes/revenue.surface.recipe.json` | `bridge.surface` | goal · operation · coming · act · flag |
| review | `lab/skills/review.SKILL.md` | `lab/recipes/review.recipe.json` | `account.review` | change · where · standing · pattern · flag |
| focus | `lab/skills/focus.SKILL.md` | `lab/recipes/focus.recipe.json` | `member.focus` | subject · standing · over_time · verdict |
| deeper-why | `lab/skills/deeper-why.SKILL.md` | `lab/recipes/deeper-why.recipe.json` | `investigation.deeper_why` | theory · evidence · test · verdict · save |

**Pairing is not filename convention.** The skill names its own recipe in
frontmatter (`input_schemas.recipe`); `<name>.recipe.json` is only a fallback.
That is why `revenue-surface.SKILL.md` correctly finds
`revenue.surface.recipe.json` despite the different separator.

Read from disk per call, **no cache above the filesystem** — the loop that matters
is edit, refresh, see the change.

### Recipe anatomy

```jsonc
{
  "recipe_id": "bridge.surface",
  "shape": "bridge",
  "applies_to_workflows": ["revenue_engine", "pnl", "expansion"],
  "noun_from": "workflow.goal.display_name",
  "slots": [{
    "id": "operation",
    "question_voice": "What moved {noun} — and where?",
    "atoms": ["waterfall", "composition-split", "entity-labels"],
    "conditional_atoms": [{ "atom": "spread", "trigger": "facts.goal.variance_flagged == true" }],
    "queries": ["movements", "movements.by_segment", "concentration"],
    "cap": 3,
    "skill_fills": ["lead_mover", "concentration", "flag_candidate", "phrasing"]
  }],
  "render_order": ["goal", "operation", "coming", "act", "flag"]
}
```

The recipe is **workflow-agnostic** — any bridge workflow reuses it; only `{noun}`
differs.

### SKILL.md anatomy

Frontmatter (`name`, `description`, `shape`, `altitude`, `inputs`,
`input_schemas`, `composes_onto`) then a body with a fixed rhythm:

1. **Boundary** — what it MAY and MUST NOT do
2. **Inputs** — including a *field-paths table* into FACTS
3. **Judgment procedure** — per slot
4. **The salience rule** — how the one flag is chosen
5. **Voice & sharpening**
6. **Output contract** — literal JSON
7. **Worked example**
8. **Never-do checklist**

### The salience rule (surface version)

First decisive pass wins; stop there; **emit exactly one**:

1. Guardrail breach (`status: "critical"`) — always wins
2. *(review only)* the change itself — adverse and material vs its own prior
3. Materiality floor
4. Adversity
5. Surprise — off-*normal* beats off-*target*
6. Actionability — final tiebreak

Then **fuse, don't stack** (the change and where it sat are one line, two parts)
and **never zero** — if nothing clears materiality, emit a calm flag
(`won_by: "calm"`). Always record `won_by`.

---

## 7. The Validator

`lib/lab/validate.ts` — **pure, and it rejects rather than warns.**

`resolvePath(facts, path)` returns `unknown[] | null`. The distinction matters:
`[]` means *resolvable but empty* (legitimate — e.g. `act_candidates` when there
is genuinely nothing to act on); `null` means *missing*.

Error codes it can emit:

```
slot_missing  slot_unknown  slot_shape  fill_missing  fill_unknown
basis_absent  basis_malformed  basis_unresolved  basis_is_judgment
number_invented  entity_invented  segment_unknown  lead_mover_unknown
tone_ungrounded  tone_exceeds  tone_softens
unusual_ungrounded  unusual_below_threshold
predictive_without_leading  forward_certainty
flag_empty  flag_slot_unknown  won_by_absent  cap_exceeded
facts_have_gaps
```

**Grounding is mandatory.** Every judgment field carries a `basis` — an array of
FACTS paths that must actually resolve. A claim with no citable path does not
render. That is a stronger promise than "the model was told to be grounded",
because it is *checked*.

`basis_is_judgment` exists because a model once cited `subject.phrasing` — its own
output — as evidence. A basis must point into FACTS, never into the judgment.

---

## 8. The renderer

`lib/agents/render.ts` — `platingPlan({recipe, facts, judgment})`, pure.

- `evaluateTrigger()` uses a **closed grammar, not `eval`** — conditional atoms
  are data, and data from a file must not be executable.
- `ATOMS` is a resolver registry keyed by atom name:
  `goal-readout · guardrail-row · spread · waterfall · composition-split ·
  entity-labels · trend-line · leading-signal · act-list · flag-callout ·
  member-readout · theory-statement · probe-table · test-readout · gaps ·
  verdict-callout · save-list`
- `components/plated/atoms.tsx` — **prop-only** React components, one per atom.
- `components/plated/PlatedSurface.tsx` — the walker.

Mounted and verifiable at **`/lab`**.

---

## 9. Frontend

Next.js **15.1.11** App Router · React **19** · Node **24.x**.

### Routes

| route | what |
|---|---|
| `/` | redirects → `/surface` |
| `/(app)/surface` | the Operating Surface |
| `/(app)/atlas` | the workflow map |
| `/(app)/threads/review` | review thread |
| `/(app)/threads/focus` | focus thread |
| `/lab` | recipe/validator/renderer workbench |
| `/login` `/register` `/auth/callback` `/auth/signout` | Supabase auth |

### API routes

| route | notes |
|---|---|
| `GET /api/agents/surface?w=revenue` | **no UI caller yet** · `maxDuration=300` |
| `POST /api/agents/deepen` | **no UI caller yet** · `maxDuration=300` |
| `GET/POST /api/atoms/query` | |
| `POST /api/atoms/materialize` | |
| `GET /api/catalog` | |
| `GET /api/insight` | |
| `GET /api/lab` | reads `lab/` off disk for the workbench |
| `POST /api/skills/run` | |

**Why `/api/agents/surface` returns FACTS as well as the judgment:** the renderer
draws figures from FACTS and only words from the judgment. Sending the judgment
alone would force the client to read numbers out of prose — the exact coupling
this tier exists to prevent.

**A rejected judgment is a 200, not an error.** The Validator refusing to render
is the system working; the client draws the facts with no judgment over them.
Branch on `renderable`.

**`/api/agents/deepen` takes FACTS from the client, deliberately.** Re-fetching
server-side would investigate a recomputed number and contradict the screen that
prompted the question. Those FACTS are *not* trusted as truth: nothing writes,
they only decide *which* metric and slice get investigated, and every figure in
the answer comes from probes this server ran.

### Components

```
AppShell.tsx        the frame — rail, top bar, panel mounts
DeepenPanel.tsx     "ask about this" — chips + agent composer   ← merged 2026-08-19
Block.tsx  Crafted.tsx  Skeleton.tsx  Toast (in shell)
InsightChart.tsx  MovementBridge.tsx  MoverComposition.tsx
FunnelTracks.tsx  ReviewBeats.tsx  SkillReading.tsx  PlanOverlay.tsx
BuildStatus.tsx  SdkGap.tsx  ThreadIcon.tsx
screens/    Atlas · Surface · ReviewThread · FocusThread
plated/     PlatedSurface · atoms
auth/       AuthCard · GoogleButton · LoginForm · RegisterForm · SetupNotice
```

`lib/store.tsx` is a hand-rolled store (no Redux/Zustand). `lib/derive.ts` (~1200
lines) turns model data into view data. `lib/css.ts` exports `` s`...` `` — a
tagged template producing inline style objects; **there is no Tailwind and no CSS
modules**, styling is inline via CSS custom properties defined in
`app/globals.css` (`--ink`, `--surface`, `--border`, `--accent`, `--neg`,
`--caution`, …).

### DeepenPanel — the two answer paths

Kept visually apart on purpose, because only one is incapable of inventing:

| | how it answers | can it invent a number? |
|---|---|---|
| **chip** | runs one named atom against the intelligence layer | **no** — no model involved |
| **textbox** | the eve agent, tools into the same layer | yes — and it is marked when it does |

Chip answers are labelled `computed`. The composer carries the resolved model
target, read from `assistantTarget()` and never hardcoded (a hardcoded label is a
small lie that survives a provider change — it went wrong that way once).

The `⚠ no data read for this answer` marker fires when an assistant turn contains
no tool part. It **does not depend on the model complying** — it is a fact about
the transcript. It marks rather than hides, because the turn may be a legitimate
greeting.

The panel is keyed on the selected block:
```tsx
{app.selectedBlock && <DeepenPanel key={app.selectedBlock} />}
```
`useEveAgent` owns its session, so remounting ends the thread with the subject.
Without the key, a thread about the movement block would keep answering questions
about the goal — same session, silently wrong subject.

### Auth

Supabase SSR. `middleware.ts` gates. `NEXT_PUBLIC_DEV_NO_AUTH=1` renders every
authed route against a stub session with no Supabase project at all —
`lib/auth/devBypass.ts` gates it on `NODE_ENV` too, so it is **inert in any built
output** (`next build` and `next start` both set production). Sign-in is
domain-restricted, default `dataactions.ai`.

---

## 10. Commands

```bash
npm run dev                    # :3000
npm run build                  # production build
npm run bench                  # Validator over fixtures — NO MODEL, works offline
npm run validate               # one judgment file
npm run worker                 # one worker on a fixture — NEEDS the key
npm run worker -- --diff       # compare judgment CALLS against the golden
npm run subagent review        # full specialist path — NEEDS the key
npm run facts                  # re-dump FACTS from the live layer
```

Other tools: `tools/ch.mjs` (ClickHouse probe), `tools/check-skill.mjs`,
`tools/dump-atlas.mjs`, `tools/probe-context.mjs`, `tools/setup-context-graphs.mjs`.

`npm run worker` prints the resolved target in its banner, so you can confirm
BaseTen actually served.

### Bench baseline (current, green)

```
expected/revenue/2025-06   PASS    0 errors  1 warning
broken/every-violation     REJECT  19 errors
```

---

## 11. Environment

`.env.local` holds real credentials — **ClickHouse password and Supabase keys.
Redact when displaying.**

| var | required | notes |
|---|---|---|
| `OPENROUTER_API_KEY` | **yes** | no local fallback exists |
| `CONTEXT_MCP_URL` | yes | `http://127.0.0.1:8083` |
| `CONTEXT_WORKSPACE_ID` | yes | `curl :8090/workspace` lists them |
| `NEXT_PUBLIC_SUPABASE_URL` / `_ANON_KEY` | for auth | anon key is public by design; RLS protects |
| `NEXT_PUBLIC_DEV_NO_AUTH` | no | dev only, inert in builds |
| `CONTEXT_API_URL` | tooling only | `:8090`, direct — graph authoring only |
| `CLICKHOUSE_*` | tooling only | **the app never queries ClickHouse at runtime** |
| `AGENT_JUDGMENT_MODEL` etc. | no | see `.env.example` |

---

## 12. Known gaps — read before proposing work

### Blocked on data, not code

1. **No guardrail targets are authored** on the context graph → every
   `guardrails[].status` is `null` → **salience test 1 can never fire** and every
   month reads calm. This is the single biggest limit on how interesting a
   judgment can be.
2. **`act_candidates` is always empty** → the `act` slot renders empty every time.
3. **`goal.target` is null** — no plan line, so goal-vs-target is unavailable and
   the tone rule loses half its input.

### Unbuilt

4. **`Surface.tsx` does not call `/api/agents/surface`.** Both agent routes exist,
   are correct, and have **no UI caller** — `grep` finds one mention of
   `/api/agents` across `app/`, `components/`, `lib/`, and it is a comment. The
   renderer is verifiable at `/lab` only. **This is the top pending item.**
6. **No lifecycle or streaming on the thick path** — a ~93s blocking call with no
   progress indication.
7. **`save.items` and materialized instances are written but never read.**
8. **Atlas (top orchestrator) does not exist.** Department heads are the ceiling.
9. **Nothing has hit the real OpenRouter endpoint yet** — no key present as of
   2026-08-19.

---

## 13. Repo gotchas

- **`da-insight-sdk/dist` is hand-patched.** `npm install` silently breaks every
  chart until 1.0.47 ships. Any install must:
  1. back up `node_modules/da-insight-sdk`
  2. use `--legacy-peer-deps` (the SDK peers React 18, repo is on 19)
  3. verify by checksum afterwards
- **`next build` and `next dev` share `.next`.** Running a build while dev is up
  clobbers the dev server's chunk graph and you get
  `Cannot find module './638.js'`. Same for any `npm install`/`uninstall` during
  dev. Fix: kill dev, `rm -rf .next`, restart.
- **`ci_postgres` has no restart policy** — see §2.
- Node is pinned to **24.x** in `engines`.

---

## 14. Style rules this codebase actually follows

Match these; they are consistent and deliberate.

- **Comments explain *why*, at length, and argue with the alternative.** Most
  files open with a block naming the decision and the option rejected. This is the
  dominant convention — a bare `// loop over slots` would be out of place.
- **Failures are returned as data, never thrown**, anywhere a screen must render
  the failure differently.
- **A gap is named, never filled.** Empty + reason beats plausible placeholder.
  This is the strongest rule in the repo.
- **Registries and tables over conditionals** — `ROUTES`, `BINDINGS`, `ATOMS`,
  the specialist registry. Adding a case should be a row.
- **No `eval`, ever** — including for recipe triggers, which are data.
- **Inline styles via `` s`…` ``** with CSS custom properties. No Tailwind.
- **Dead state gets deleted**, not left for someone to wire up later and wonder
  why it never fires.

---

## 15. Vocabulary

| term | means |
|---|---|
| **context graph** / decision scope | the model of a workflow: goal, drivers, guardrails, dimensions, cadence, window |
| **atom** / atomic insight | one single-question analysis. 28 atoms live on this workspace, over 12 distinct `insight_type`s: comparison, contributor, correlation, delta, dimension_decomposition, funnel, metric_decomposition, outliers, ranking, summary, trend, variance. The mirror exposes no "implemented" flag — coverage has to be found by calling. |
| **skill** | **ambiguous — check which:** backend `app/skills/*.yaml` is an ordered list of atoms to *run*, no judgment in it. `lab/skills/*.SKILL.md` is the *judgment* layer and has no backend counterpart. |
| **recipe** | the locked template — slots, atoms, order, `skill_fills` |
| **FACTS** | the assembled numbers a judgment is made against |
| **judgment** | the model's slot-fills — words only, never figures |
| **slot** | one section of a surface |
| **fill** | one field the skill returns for a slot |
| **basis** | the FACTS paths a fill rests on — mandatory, checked |
| **plating** | turning recipe + facts + judgment into a render plan |
| **thin / thick** | a specialist that derives from surface FACTS vs one that probes |
| **department head** | the per-workflow agent |
| **Atlas** | the map screen; also the not-yet-built top orchestrator |
