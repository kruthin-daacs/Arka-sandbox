# Arka Agentic Codebase Deep Dive

Purpose: this is a dense handoff document for a technical deep dive with the founder/team, or for giving to Claude/another AI so it can answer detailed questions about the codebase without rediscovering the architecture.

Last written from the local tree on 2026-08-24.

## 1. One-Sentence Summary

Arka is a Next.js decision-intelligence sandbox where the UI reads business context from the Context Intelligence stack, assembles grounded Revenue FACTS, runs a constrained judgment worker over a skill/recipe pair, validates the model's output, and plates the result back into UI without letting the model invent numbers or structure.

## 2. The Core Agentic Contract

The whole architecture is built around this invariant:

```text
FACTS    -> figures
RECIPE   -> structure
JUDGMENT -> words
```

Meaning:

- FACTS own all numbers, metric names, periods, guardrails, movers, segment shares, trends, act candidates, and gaps.
- RECIPE owns the product structure: slots, atoms, render order, caps, and the exact fields the model may fill.
- JUDGMENT owns interpretation only: which movement matters, whether concentration is unusual, what deserves the flag, and the exact wording.
- The model must not compute numbers.
- The model must not add, remove, rename, or reorder slots/atoms.
- The model must cite `basis` paths into FACTS for every judgment field.
- The validator rejects ungrounded or structurally invalid judgment before render.

This is why the system is agentic but bounded. The AI is used for senior-operator judgment, not for metric computation or UI generation.

## 3. Current End-To-End Wired Path

The agentic Revenue path that is currently wired:

```text
Business data / semantic model
  -> Context graph
  -> context_intelligence_mcp REST mirror
  -> Arka server context client
  -> workflow graph resolution
  -> Revenue FACTS assembly
  -> Revenue skill + recipe pair
  -> model worker via OpenRouter
  -> JSON extraction
  -> validator
  -> plating plan
  -> plated React atoms
  -> UI surface
```

The specific items currently working:

- Data -> Context graph
- Context graph -> MCP mirror
- MCP mirror -> Arka surface
- Revenue facts assembly
- Revenue skill/recipe -> model worker
- OpenRouter fixture judgment
- Validator/plating

## 4. Two Different Meanings Of "Agent" In This Repo

There are two separate agent concepts. Do not conflate them.

### 4.1 Judgment / Workflow Agent

This is the main architecture for the product's agentic operating surface.

Key files:

- `lib/agents/workflow-agent.ts`
- `lib/agents/worker.ts`
- `lib/agents/library.ts`
- `lib/agents/render.ts`
- `lib/agents/specialists.ts`
- `lib/agents/subagents/*.ts`
- `lab/skills/*.SKILL.md`
- `lab/recipes/*.recipe.json`
- `lib/lab/validate.ts`

This path is structured and validator-gated. It is the one that implements FACTS -> RECIPE -> JUDGMENT.

### 4.2 Eve Assistant Agent

This is a chat-style assistant entry point using the `eve` package.

Key files:

- `agent/agent.ts`
- `agent/channels/eve.ts`
- `agent/tools/*.ts`
- `components/DeepenPanel.tsx`

`agent/agent.ts` defines the assistant model and context window. `agent/channels/eve.ts` defines auth channels for Eve. `agent/tools` expose Context Intelligence actions to the assistant. The Deepen panel uses `useEveAgent()` for interactive follow-up chat.

This is separate from the validator-gated workflow agent. It can be useful for scoped questions, but the deepest safety contract lives in the workflow agent/worker/validator path.

## 5. External Stack

Arka is not supposed to query raw warehouse tables directly.

Expected stack:

```text
Arka Next.js app :3000
  -> context_intelligence_mcp REST mirror :8083
  -> Context-Intelligence FastAPI :8090
  -> ClickHouse / semantic layer
```

Important rule:

- Arka talks to `context_intelligence_mcp`.
- Arka does not talk to ClickHouse directly.
- The semantic layer owns metric definitions.
- No sample/mock business data should be used as a fallback.

## 6. Main File Structure

High-level repo structure relevant to the agentic layer:

```text
app/
  api/
    agents/
      surface/route.ts       Agentic judged surface API
      deepen/route.ts        Specialist/deeper investigation API
    skills/run/route.ts      Live backend skill-run normalization

components/
  JudgedReading.tsx          UI wrapper for judged/plated surface
  DeepenPanel.tsx            Scoped Eve assistant panel
  plated/
    PlatedSurface.tsx        Renders plating plan
    atoms.tsx                Atom components for plated UI

lib/
  agents/
    workflow-agent.ts        Top-level workflow orchestration
    worker.ts                Model worker + JSON extraction + validation retry
    library.ts               Loads SKILL.md + paired recipe
    render.ts                Converts recipe + facts + judgment into plating plan
    specialists.ts           Specialist registry + spawn logic
    subagents/
      review.ts              Thin period-change specialist
      focus.ts               Thin member/slice specialist
      deeper-why.ts          Thick probe-running investigation specialist
    model.ts                 OpenRouter model config
    model-label.ts           UI model label helper
    types.ts                 Agent-layer shared types

  context/
    client.ts                Server-only MCP mirror client
    workflows.ts             Maps Arka workflows to context graphs
    graph.ts                 Normalizes context graph shapes for UI
    adapt.ts                 Adapts live model into existing UI data shapes
    compose.ts               Composes server payloads
    types.ts                 Observed Context Intelligence types

  facts/
    revenue.ts               Assembles RevenueFacts from context graph + insight queries

  lab/
    validate.ts              Judgment validator

lab/
  skills/
    revenue-surface.SKILL.md
    review.SKILL.md
    focus.SKILL.md
    deeper-why.SKILL.md
  recipes/
    revenue.surface.recipe.json
    review.recipe.json
    focus.recipe.json
    deeper-why.recipe.json
  fixtures/
  expected/
  schemas/

tools/
  dump-facts.mjs             Dumps assembled facts
  check-agent-contracts.mjs  Checks skill recipe pairing, render order, atom resolvers/components
  run-worker.mjs             Runs worker locally
  run-subagent.mjs           Runs specialist locally
  trace-agent.mjs            Offline FACTS + judgment + validator + plating trace
  validate.mjs               Validates judgment files
  bench.mjs                  Offline regression validator bench
```

## 7. Context Intelligence Boundary

File: `lib/context/client.ts`

This is the single server-side HTTP boundary from Arka to the MCP mirror.

Important behavior:

- Server-only: it throws if used in the browser.
- Requires `CONTEXT_MCP_URL` and `CONTEXT_WORKSPACE_ID`.
- Returns failures as data via `{ error, hint?, compute? }`.
- Does not throw service failures into the UI path.
- Retries transport failures only.
- Uses longer timeout for insight/skill runs.

Important exports:

- `listDecisions()`
- `getDecision(contextGraphId)`
- `listAltitudes()`
- `listAltitudeWorkflows()`
- `listMetrics()`
- `getMetricDefinition()`
- `runInsight(q)`
- `listAtomicInsights()`
- `queryAtom(atomId, q)`
- `materializeAtom(atomId, q)`
- `listSkills()`
- `getSkill(name)`
- `runSkill(name, contextGraphId, window)`
- `isFailure(value)`

Important environment variables:

```text
CONTEXT_MCP_URL
CONTEXT_WORKSPACE_ID
CONTEXT_MCP_TIMEOUT_MS        default 30000
CONTEXT_SKILL_TIMEOUT_MS      default 120000
CONTEXT_MCP_RETRIES           default 1
```

Error behavior:

- 4xx/5xx responses are normalized into readable `ApiFailure`.
- Compute failures can be marked with `compute: true`.
- A warehouse failure can leave metadata/context graph routes working while insight queries fail.
- UI/API layers generally return these as JSON states, not crashes.

## 8. Workflow Graph Resolution

File: `lib/context/workflows.ts`

This binds app-level workflows to Context Intelligence decision scopes/context graphs.

Current workflow aliases:

```ts
revenue: ["revenue_engine", "revenue"]
activation: ["activation"]
```

They can be overridden with:

```text
ARKA_SPACE_REVENUE
ARKA_SPACE_ACTIVATION
```

Important exports:

- `resolveWorkflows()`
- `loadWorkflowGraph(workflow)`
- `isMiss(value)`

Behavior:

1. Calls `listDecisions()`.
2. Finds a decision whose name matches a workflow alias.
3. Returns `{ workflow, contextGraphId, spaceName }`.
4. If not found, returns a `WorkflowMiss` with the available graph names and a reason.
5. `loadWorkflowGraph()` fetches the full context graph via `getDecision(contextGraphId)`.

This is what lets Arka avoid hardcoding a specific graph ID.

## 9. Revenue FACTS Assembly

File: `lib/facts/revenue.ts`

This is one of the most important files in the agentic architecture. It converts a context graph plus insight query results into a single grounded `RevenueFacts` object.

Main output shape:

```ts
interface RevenueFacts {
  workflow: string;
  shape: string;
  period: { current: string; prior: string | null; grain: string };
  goal: {
    metric: string;
    value: number | null;
    unit: string | null;
    target: number | null;
    prior: number | null;
    variance_flagged: boolean;
  };
  guardrails: FactsGuardrail[];
  movements: FactsMovement[];
  base_by_segment: Record<string, number>;
  base_by_segment_absolute: Record<string, number>;
  concentration: FactsConcentration[];
  trend: Record<string, { period: string; value: number }[]>;
  leading: FactsLeading | null;
  act_candidates: FactsActCandidate[];
  gaps: string[];
}
```

What it reads from the context graph:

- `dcg_config`
- `context_data`
- `space_name`
- `fromtime`
- `totime`
- `cadences`
- `primary_dimension`
- `goal_metric`
- `driver_metrics`
- `guardrail_metrics`
- `leading_metrics`
- `act_rules`

What it queries:

- Trend series via `runInsight({ insight_type: "trend", ... })`
- Segment contribution via `runInsight({ insight_type: "contributor", dimensions: [...] })`

Important deterministic computations:

- Period labels are derived by grain.
- Prior period is derived via `shift()`.
- Movement kind is based on `desired_direction`: down = subtract, otherwise add.
- Movement values are absolute magnitudes.
- Segment shares are normalized absolute shares.
- Concentration is computed as `share_of_mover / share_of_base`.
- Guardrail status is computed from authored threshold and desired direction.
- Guardrails currently read only `nominal` or `critical` because the graph authors one threshold and no warn band.
- `act_candidates` are produced from authored `act_rules`, signals, thresholds, and value at risk.

Important safety feature: `gaps`.

`gaps` is not decoration. It records what could not be grounded or computed. Examples:

- Guardrails have no target/threshold.
- Goal has no target.
- Guardrails have no desired direction.
- Warehouse reads failed.
- No act rules exist.
- Act candidates are empty because no entity tripped authored rules.
- Leading metric is absent.
- Leading metric has too few points.

The skill and validator need this because the model must not treat a failed query as a zero or a quiet period.

## 10. Workflow Agent Orchestration

File: `lib/agents/workflow-agent.ts`

This is the top-level product workflow agent.

Current binding:

```ts
const BINDINGS = {
  revenue: {
    surfaceSkill: "revenue-surface",
    assemble: async (graph) => assembleRevenueFacts(graph),
  },
};
```

Important implication:

- Revenue has a workflow agent.
- Activation may be modeled in the UI, but it is not currently bound to the workflow-agent path.
- Adding another workflow should mean adding a binding with a surface skill and an assemble function.

Important exports:

- `hasAgent(workflow)`
- `agentWorkflows()`
- `openSurface(workflow, order?)`
- `routeFor(slot, focus?)`
- `routableSlots()`
- `tapFlag(...)`
- `specialistNames`

### 10.1 `openSurface(workflow, order?)`

Main flow:

```text
openSurface(workflow, optional beat order)
  -> look up binding
  -> load workflow graph
  -> handle no graph / service failure
  -> assemble facts
  -> load skill/recipe pair
  -> optionally reorder recipe render_order from beat order
  -> runWorker({ pair, facts })
  -> platingPlan({ recipe, facts, judgment if renderable })
  -> return SurfaceResult
```

Returned `SurfaceResult` includes:

- `workflow`
- `contextGraphId`
- `facts`
- `renderOrder`
- `skill`
- `recipeId`
- `plating`
- `judgment`
- `verdict`
- `renderable`
- `attempts`
- `raw?`
- `error?`

### 10.2 Beat Order -> Recipe Slot Order

`recipeWithOrder()` maps UI beat questions to recipe slots:

```ts
"where does recurring revenue stand right now?" -> "goal"
"what is moving it?" -> "operation"
"what needs me today?" -> "act"
```

It then updates `render_order` without changing the recipe slots themselves.

This lets UI plan reordering influence presentation order while still respecting the recipe.

### 10.3 `routeFor(slot, focus?)`

Routes a user tap/follow-up to a specialist.

Current routes:

```ts
flag      -> deeper-why
operation -> deeper-why
goal      -> deeper-why
coming    -> deeper-why
period    -> review
member    -> focus
act       -> null
```

If `focus.member` exists, it routes to `focus` regardless of slot.

### 10.4 `tapFlag(...)`

Main specialist-spawn entry point.

It:

1. Chooses specialist via requested name or `routeFor()`.
2. Validates specialist exists.
3. Finds a lead metric from concentration, movements, or goal.
4. Builds `SpawnScope`.
5. Builds `InheritedFacts`.
6. Calls `spawn(name, input)`.

It widens period labels into dates through `widen()`.

## 11. Skill + Recipe Library

File: `lib/agents/library.ts`

This loads local skill and recipe files.

Important functions:

- `loadRecipePair(skillName)`
- `listRecipes()`
- `isLibraryError(value)`

How it works:

1. Reads `lab/skills/${skillName}.SKILL.md`.
2. Parses frontmatter manually via `splitFrontmatter()`.
3. Reads `input_schemas.recipe` from frontmatter.
4. Defaults to `${skillName}.recipe.json` if no recipe is named.
5. Loads recipe from `lab/recipes`.
6. Verifies recipe has non-empty `slots`.
7. Returns `{ id, spec, skill, meta }`.

Skill body becomes the model system prompt.

Recipe spec becomes the fixed frame passed to the model and validator.

## 12. Revenue Surface Skill

File: `lab/skills/revenue-surface.SKILL.md`

This is the system instruction for the Revenue surface judgment worker.

It says the model is an analyst reading a Revenue operating surface.

Key boundaries:

- MAY fill only `skill_fills` fields named by recipe.
- MAY select exactly one flag.
- MAY set tone/phrasing within rules.
- MUST NOT produce/change a number.
- MUST NOT choose/add/remove/reorder atom or slot.
- MUST NOT state cause. Causes belong to Deeper Why.
- MUST NOT exceed or undercut the alarm facts justify.
- MUST return only the contracted JSON object.

Important judgment slots:

- `goal`: decides tone and flag candidacy from guardrails/target.
- `operation`: chooses lead mover, concentration, unusualness, phrasing.
- `coming`: surfaces leading/trend risk if grounded.
- `act`: ranks act candidates already provided by FACTS.
- `flag`: chooses the one final flag using salience.

Important salience rule:

1. Guardrail breach wins.
2. Materiality.
3. Adversity.
4. Surprise.
5. Forward risk.
6. Actionability.

Every field must include `basis` paths into FACTS.

The skill explicitly says to fuse related concerns rather than stack multiple flags, and to emit a calm flag if nothing materially needs attention.

## 13. Revenue Surface Recipe

File: `lab/recipes/revenue.surface.recipe.json`

Recipe ID: `bridge.surface`

Shape: `bridge`

Kind: `operating_surface`

Applies to:

- `revenue_engine`
- `pnl`
- `expansion`

Important fields:

- `noun_from`: where the UI noun should come from.
- `slots`: fixed structure.
- `render_order`: default slot order.

Slots:

1. `goal`
   - question: `Where does {noun} stand?`
   - atoms: `goal-readout`, `guardrail-row`
   - conditional atom: `spread` if `facts.goal.variance_flagged == true`
   - skill fills: `tone`, `flag_candidate`

2. `operation`
   - question: `What moved {noun} — and where?`
   - atoms: `waterfall`, `composition-split`, `entity-labels`
   - skill fills: `lead_mover`, `concentration`, `flag_candidate`, `phrasing`

3. `coming`
   - question: `What's coming?`
   - atoms: `trend-line`
   - conditional atom: `leading-signal` if `facts.leading != null`
   - skill fills: `surface`, `mode`, `flag_candidate`, `phrasing`

4. `act`
   - question: `Who needs me?`
   - atoms: `act-list`
   - cap: `3`
   - skill fills: `ranked`

5. `flag`
   - atoms: `flag-callout`
   - selected by salience rule
   - skill fills: `slot`, `won_by`, `one_liner`

## 14. Model Worker

File: `lib/agents/worker.ts`

This is where model judgment happens.

Important functions:

- `runWorker(...)`
- `extractJson(text)`
- `buildRecipeTurn(pair)`
- `buildFactsTurn(facts)`
- `buildRetry(previous, verdict)`

### 14.1 Prompt Shape

The worker sends:

1. System prompt = skill body from `.SKILL.md`.
2. User message 1 = recipe + exact return contract.
3. User message 2 = FACTS, optionally prefixed by specialist extra context.

The recipe turn includes:

- Full recipe JSON.
- A generated return skeleton requiring one object key per slot.
- The `basis` requirement.
- Instruction to answer only after FACTS are provided.

The facts turn includes:

- Full FACTS JSON.
- Statement that every emitted figure must appear there verbatim.

### 14.2 JSON Extraction

`extractJson()` is robust to:

- Raw JSON.
- JSON inside fenced code blocks.
- Preamble/postamble text, as long as there is a parseable object.

It scans braces while respecting strings and escapes.

If extraction fails, the result is a validator-style error code such as `unparseable`.

### 14.3 Validation + Retry

After extraction:

1. Calls `validateJudgment({ recipe, facts, judgment })`.
2. If valid, returns renderable result.
3. If invalid and retries remain, appends the bad answer and a correction prompt.
4. Retry prompt includes validator findings and instructs the model not to change structure.

Default retries: `1`.

### 14.4 Worker Result

Returns:

```ts
interface WorkerResult {
  judgment: Judgment | null;
  verdict: Verdict;
  renderable: boolean;
  attempts: number;
  error?: string;
  raw?: string;
}
```

Important behavior:

- Missing OpenRouter API key returns setup error.
- Model reachability errors become non-renderable worker results.
- Rejected judgment is a normal result, not a thrown exception.

## 15. Model Configuration

File: `lib/agents/model.ts`

Uses:

- `ai`
- `@openrouter/ai-sdk-provider`

Default judgment model:

```text
deepseek/deepseek-v4-flash-0731
```

Environment variables:

```text
OPENROUTER_API_KEY
OPENROUTER_SITE_URL
AGENT_JUDGMENT_MODEL        default deepseek/deepseek-v4-flash-0731
AGENT_ASSISTANT_MODEL       default same as judgment model
AGENT_PROVIDER_ORDER        default BaseTen
AGENT_ALLOW_FALLBACKS       "1" enables fallbacks
AGENT_ASSISTANT_CONTEXT     default 131072
```

`judgmentModel()` and `assistantModel()` both use temperature `0`.

`judgmentTarget()` is used in errors and diagnostics.

File: `lib/agents/model-label.ts`

`assistantTarget()` returns a compact UI label like:

```text
deepseek-v4-flash-0731 · BaseTen
```

## 16. Validator

File: `lib/lab/validate.ts`

This is the primary safety mechanism.

Important exports:

- `resolvePath(facts, path)`
- `validateJudgment({ recipe, facts, judgment })`

Key type:

```ts
interface Verdict {
  ok: boolean;
  errors: Finding[];
  warnings: Finding[];
}
```

### 16.1 Structural Validation

Checks:

- Every recipe slot exists in judgment.
- Judgment does not include unknown slots, except private `_` keys.
- Each slot fill is an object.
- Required `skill_fills` exist.
- Unknown fills are rejected.
- `basis` exists and is a non-empty array.

Error codes include:

- `slot_missing`
- `slot_unknown`
- `slot_shape`
- `fill_missing`
- `fill_unknown`
- `basis_absent`
- `basis_malformed`

### 16.2 Grounding Validation

Every `basis` path must resolve into FACTS.

If a basis path points into another judgment slot rather than FACTS, validator emits:

- `basis_is_judgment`

Otherwise unresolved paths emit:

- `basis_unresolved`

`resolvePath()` supports object paths and array matching by `name`, `movement`, or `segment`.

### 16.3 Number Invention Detection

Validator collects all finite numbers in FACTS.

It then scans strings in judgment fields for numbers and ensures each number is grounded.

Allows near matches for:

- exact value
- percent-scaled value
- absolute value
- absolute percent-scaled value

Error:

- `number_invented`

This catches prose such as "churn rose by 42%" if 42 is not present/derivable from FACTS.

### 16.4 Flag Validation

Checks:

- `flag.won_by` exists.
- `flag.slot` is declared if `won_by` is not calm.
- `flag.one_liner` exists.

Errors:

- `won_by_absent`
- `flag_slot_unknown`
- `flag_empty`

### 16.5 Tone / Guardrail Validation

Checks:

- If guardrail statuses are all null, tone cannot be elevated beyond `plain`.
- `critical` tone requires an actual critical guardrail.
- Critical guardrail may not be softened.

Errors:

- `tone_ungrounded`
- `tone_exceeds`
- `tone_softens`

### 16.6 Target / Plan Line Validation

If `FACTS.goal.target` is not authored, judgment cannot mention target/plan language unless it is explicitly saying the target is absent.

Error:

- `target_unauthored`

### 16.7 Operation Validation

Checks:

- `lead_mover` exists in `FACTS.movements`.
- Concentration segment exists in `base_by_segment`.
- If concentration is marked unusual, there must be an `over_index`.
- Unusual threshold is `over_index >= 1.25`.

Errors:

- `lead_mover_unknown`
- `segment_unknown`
- `unusual_ungrounded`
- `unusual_below_threshold`

### 16.8 Review/Focus-Style Validation

There is also validation for slots such as `where` and `change`, used by review/focus recipes.

It checks segment validity and unusual concentration.

### 16.9 Coming Validation

Checks:

- `mode: "predictive"` requires `FACTS.leading`.
- Forward-looking language should be if-it-holds, not certain.

Error:

- `predictive_without_leading`

Warning:

- `forward_certainty`

### 16.10 Act Validation

Checks:

- Ranked act list cannot exceed recipe cap.
- Entities must come from `FACTS.act_candidates`.

Errors:

- `cap_exceeded`
- `entity_invented`

### 16.11 FACTS Gaps Warning

If `facts.gaps` exists and has entries, validator adds warning:

- `facts_have_gaps`

This does not necessarily reject; it warns that slots resting on those fields are weaker.

## 17. Plating / Rendering Plan

File: `lib/agents/render.ts`

The plating layer turns deterministic facts + recipe + optional judgment into a UI-ready plan.

Important exports:

- `knownAtoms()`
- `evaluateTrigger(trigger, facts)`
- `platingPlan({ recipe, facts, judgment })`

### 17.1 Trigger Grammar

Triggers are intentionally small:

```text
facts.path == literal
facts.path != literal
```

Supported literals:

- `true`
- `false`
- `null`
- numbers
- strings

No eval. Recipe files are data, not executable code.

### 17.2 Atom Resolver Registry

`ATOMS` maps atom names to resolver functions.

Current atoms include:

- `goal-readout`
- `guardrail-row`
- `spread`
- `waterfall`
- `composition-split`
- `entity-labels`
- `trend-line`
- `leading-signal`
- `act-list`
- `flag-callout`
- `member-readout`
- `theory-statement`
- `probe-table`
- `test-readout`
- `verdict-callout`
- `save-list`

Important concept:

- Some atoms draw from FACTS only.
- Some are words-only and require judgment fills.
- Atom components do not fetch data.
- Atom components do not decide structure.

Words-only atoms:

- `flag-callout`
- `theory-statement`
- `verdict-callout`
- `save-list`

### 17.3 Plating Plan Shape

```ts
interface PlatingPlan {
  recipeId: string;
  noun: string | null;
  slots: PlatedSlot[];
  notes: string[];
}

interface PlatedSlot {
  id: string;
  question: string | null;
  atoms: PlatedAtom[];
  fills: Record<string, unknown> | null;
  judged: boolean;
}
```

Behavior:

- Resolves noun from recipe `noun_from`, with fallback to `goal.metric` or `scope.question`.
- Uses `render_order` if present, otherwise recipe slot order.
- Adds notes if render order names unknown slots.
- Adds notes if an atom has no resolver.
- Adds notes if non-words atom has no data.
- If judgment is absent/rejected, it still plates FACTS-driven atoms, but fills are null.

This is how the UI can render "figures only" when judgment fails.

## 18. Plated React UI

Files:

- `components/plated/PlatedSurface.tsx`
- `components/plated/atoms.tsx`
- `components/JudgedReading.tsx`
- `lib/useJudgedSurface.ts`

### 18.1 `useJudgedSurface`

File: `lib/useJudgedSurface.ts`

Client hook that calls:

```text
GET /api/agents/surface?w=<workflow>&order=<beat order>
```

State machine:

```ts
idle
loading
error
unjudged
rejected
ready
```

Timeout budget:

```text
300 seconds
```

Interpretation:

- If no plating in response, state is `error`.
- If `renderable`, state is `ready`.
- If non-renderable with `error`, state is `unjudged`.
- If non-renderable without `error`, state is `rejected`.

### 18.2 `JudgedReading`

File: `components/JudgedReading.tsx`

UI wrapper that:

- Calls `useJudgedSurface`.
- Shows loading skeleton while reading/assembling/judging.
- Shows retry on error.
- Shows skill + recipe ID + attempts.
- Shows "Re-judge" button.
- Passes plating plan into `PlatedSurface`.
- Shows validator findings when judgment is rejected.

Even though the user asked not to mention this in the changelog, this component is important for the code deep dive because it is the main UI consumer of the workflow-agent API.

### 18.3 `PlatedSurface`

File: `components/plated/PlatedSurface.tsx`

Renders a `PlatingPlan`.

Important behavior:

- If rejected, shows "Figures only. The judgment did not pass the validator..."
- Iterates recipe slots.
- Renders slot question.
- Renders atom components.
- Renders `fills.phrasing` if present.
- Shows "no judgment for this slot" when appropriate.
- Shows plan notes.

### 18.4 Atom Components

File: `components/plated/atoms.tsx`

Atom components are prop-only renderers. They do not fetch and do not make agentic decisions.

Examples:

- `GoalReadout`: renders goal metric, value, prior, target.
- `GuardrailRow`: renders guardrail values/statuses.
- `Waterfall`: renders movement table and simple worsened marker.
- `CompositionSplit`: renders mover split by segment plus over-index.
- `TrendLine`: renders mini bars for trend series.
- `LeadingSignal`: renders leading metric and point count.
- `ActList`: renders act candidates ordered by judgment ranking if available.
- `FlagCallout`: renders selected flag one-liner.
- `MemberReadout`: renders focus member share and peers.
- `TheoryStatement`, `ProbeTable`, `TestReadout`, `VerdictCallout`, `SaveList`: investigation/specialist atoms.

## 19. Agent API Routes

### 19.1 Surface Agent API

File: `app/api/agents/surface/route.ts`

Endpoint:

```text
GET /api/agents/surface?w=<workflow>&order=<newline-separated beat order>
```

Behavior:

1. Reads workflow from `w`, default `revenue`.
2. Reads optional `order`.
3. Validates workflow via `isWorkflow`.
4. Checks `RUNNABLE_WORKFLOWS`.
5. Calls `openSurface(asked, order)`.
6. If result has plain error and no verdict, returns `{ ...error, renderable: false }` with HTTP 200.
7. Otherwise returns result with HTTP 200.

Max duration:

```ts
export const maxDuration = 300;
```

Important: agent failures are represented as JSON state; many are HTTP 200 because they are product states, not route crashes.

### 19.2 Deepen / Specialist API

File: `app/api/agents/deepen/route.ts`

Endpoint:

```text
POST /api/agents/deepen
```

Request fields:

```ts
{
  workflow?: string;
  contextGraphId?: string;
  slot?: string;
  question?: string;
  facts?: Facts;
  focus?: { dimension: string; member: string } | null;
}
```

Behavior:

1. Parses JSON.
2. Validates workflow.
3. Requires `contextGraphId`.
4. Requires `slot`.
5. Requires `facts`; the investigation starts from figures already on screen.
6. Normalizes focus.
7. Checks `routeFor(slot, focus)`.
8. Calls `tapFlag(...)`.
9. Returns plain agent errors as HTTP 200 renderable false.
10. Returns specialist result as HTTP 200.

Important: passing `facts` from the surface avoids re-grounding the investigation in a different context than the user is seeing.

### 19.3 Backend Skill Run API

File: `app/api/skills/run/route.ts`

This is separate from the local model worker. It calls Context Intelligence service skill runs through `runSkill()`.

It normalizes step readings into `readingText`.

Used for live service skills/build plans, not necessarily the local OpenRouter judgment worker.

## 20. Specialists / Subagents

The specialist framework is in:

- `lib/agents/specialists.ts`
- `lib/agents/subagents/review.ts`
- `lib/agents/subagents/focus.ts`
- `lib/agents/subagents/deeper-why.ts`

### 20.1 Specialist Registry

File: `lib/agents/specialists.ts`

Key types:

```ts
interface Specialist {
  name: string;
  thickness: "thin" | "thick";
  purpose: string;
  assemble(input): Promise<{ facts: Facts; probes: Probe[] }>;
  brief?(input, facts): string;
}
```

Key functions:

- `register(specialist)`
- `specialist(name)`
- `specialistNames()`
- `spawn(name, input)`

`spawn()` flow:

```text
find specialist
  -> load recipe pair by specialist name
  -> specialist.assemble(input)
  -> runWorker({ pair, facts, extraContext: brief })
  -> platingPlan({ recipe, facts, judgment if renderable })
  -> return SubAgentResult
```

This makes specialists use the same skill/recipe/worker/validator/plating machinery as the main surface agent.

### 20.2 Review Specialist

File: `lib/agents/subagents/review.ts`

Name: `review`

Thickness: `thin`

Purpose:

```text
What changed this period, and is the change new
```

What it does:

- Reads surface facts.
- Computes deltas from value vs prior.
- Computes change ratios.
- Marks adverse movements depending on add/subtract kind.
- Ranks changes by absolute delta.
- Adds gaps if no movement has prior.
- Adds gaps if goal has no prior.

It returns facts shaped around:

- `workflow`
- `shape: "account"`
- `scope`
- `period`
- `goal` with delta/change_ratio
- `changes`
- `guardrails`
- `base_by_segment`
- `trend`
- `gaps`

It explicitly tells the worker not to subtract anything itself because deltas are precomputed.

### 20.3 Focus Specialist

File: `lib/agents/subagents/focus.ts`

Name: `focus`

Thickness: `thin`

Purpose:

```text
How one member of a slice sits against the rest of the book
```

What it does:

- Reads `focus.member` and dimension.
- Checks whether member exists in `base_by_segment`.
- Computes subject standing across movements.
- Computes `share_of_mover`.
- Carries over-index from surface concentration.
- Builds peers list sorted by share of base.

It returns facts shaped around:

- `workflow`
- `shape: "member"`
- `scope`
- `period`
- `member`
- `standing`
- `peers`
- `trend`
- `gaps`

Its brief explicitly says: describe where it sits, do not state cause.

### 20.4 Deeper Why Specialist

File: `lib/agents/subagents/deeper-why.ts`

Name: `deeper-why`

Thickness: `thick`

Purpose:

```text
Why the flagged figure moved, tested against a probe
```

This is the only specialist meant to step toward causal investigation.

Opening probes:

- `by_segment`: contributor query
- `trend`: trend query
- `outliers`: outliers query

Confirming probes:

- `prior_period`: previous period contributor query
- `variance`: variance query
- `control_chart`: xmr query
- `top_mover`: outliers query

Flow:

1. Runs opening probes in parallel.
2. Calls `chooseTest()` with model to pick one confirming probe.
3. Runs chosen confirming probe.
4. Builds investigation FACTS:
   - `workflow`
   - `shape: "investigation"`
   - `scope`
   - `period`
   - `probes`
   - `gaps`
   - `confirming_probe`
5. Runs worker with `deeper-why` skill/recipe.

Important details:

- Probe failures become `Probe` rows with `rows: null` and `error`.
- Probe failures become gaps.
- `chooseTest()` falls back to `prior_period` if model choice fails.
- The theory/test choice itself uses the same judgment model but a tiny JSON response.

## 21. Eve Assistant + Deepen Panel

File: `components/DeepenPanel.tsx`

This panel uses:

```ts
const agent = useEveAgent();
```

It:

- Derives the selected block context from app state.
- Shows suggested chips from `deriveDeepen(...)`.
- Sends questions with an explicit hidden scope block:

```text
<<scope>>
The operator is looking at the "<subject>" block on the <workflow> surface. Read that context before answering.
<</scope>>

<question>
```

- Displays assistant messages.
- Flags responses that contain text but no tool call as "no data read for this answer".
- Shows model label: `<model> · writes prose, reads the same layer`.

Important distinction:

- The Deepen panel chat is not the same as the validated workflow-agent result.
- It is scoped and tool-aware, but the component itself warns if no data was read.

Files:

- `agent/agent.ts`: defines Eve agent model as `assistantModel()` and context window.
- `agent/channels/eve.ts`: auth channels: `vercelOidc`, `localDev`, `placeholderAuth`.
- `agent/tools/*.ts`: Context Intelligence tools exposed to the assistant.

Agent tools include:

- `list_decisions`
- `get_decision`
- `list_altitudes`
- `describe_model`
- `describe_semantic_model`
- `manage_semantic_model`
- `run_insight`
- `revenue_movement`
- `list_atoms`
- `query_atom`
- `materialize_atom`
- `atom_instances`
- `list_skills`
- `run_skill`
- `out_of_scope`

## 22. Skill / Recipe Files Beyond Revenue Surface

Current local skills:

- `lab/skills/revenue-surface.SKILL.md`
- `lab/skills/review.SKILL.md`
- `lab/skills/focus.SKILL.md`
- `lab/skills/deeper-why.SKILL.md`

Current local recipes:

- `lab/recipes/revenue.surface.recipe.json`
- `lab/recipes/review.recipe.json`
- `lab/recipes/focus.recipe.json`
- `lab/recipes/deeper-why.recipe.json`
- `lab/recipes/variants/*.recipe.json`

Pattern:

- Skill = behavioral contract and judgment procedure.
- Recipe = slots, atoms, queries, cap, render order, and `skill_fills`.
- Pairing is by skill frontmatter `input_schemas.recipe`, not necessarily filename.
- Worker reads both at runtime, so skill edits can change model behavior without TypeScript changes.
- Expected judgment fixtures may declare `_recipe` to validate against a recipe variant.

## 23. Tooling And Scripts

From `package.json`:

```json
{
  "dev": "next dev",
  "build": "next build",
  "build:check": "NEXT_DIST_DIR=.next-build next build",
  "start": "next start",
  "facts": "node --env-file=.env.local tools/dump-facts.mjs",
  "validate": "node tools/validate.mjs",
  "bench": "node tools/bench.mjs",
  "contracts": "node tools/check-agent-contracts.mjs",
  "trace": "node tools/trace-agent.mjs",
  "worker": "node --env-file=.env.local tools/run-worker.mjs",
  "subagent": "node --env-file=.env.local tools/run-subagent.mjs"
}
```

Useful deep-dive commands:

```bash
npm run facts
npm run contracts
npm run trace
npm run trace -- revenue-surface lab/fixtures/revenue/2025-06.facts.json lab/expected/revenue/2025-06.judgment.json --json --out /tmp/arka-agent-trace.json
npm run worker -- revenue-surface
npm run subagent -- deeper-why
npm run validate
npm run bench
```

Check exact CLI args inside the relevant `tools/*.mjs` file before running if unsure.

## 24. Failure Modes

The system intentionally distinguishes failure types.

### 24.1 No Context Config

Cause:

- `CONTEXT_MCP_URL` or `CONTEXT_WORKSPACE_ID` missing.

Result:

- `lib/context/client.ts` returns `NOT_CONFIGURED`.
- UI/API can render empty/error reason.

### 24.2 No Workflow Graph

Cause:

- Workspace has no decision whose name matches workflow aliases.

Result:

- `WorkflowMiss` with available spaces and reason.

### 24.3 Intelligence Layer Unavailable

Cause:

- MCP mirror down.
- Context Intelligence backend down.
- Timeout.

Result:

- `ApiFailure` with hint.

### 24.4 Warehouse Compute Failure

Cause:

- Insight route reaches backend but query/warehouse compute fails.

Result:

- Facts assembly may record gaps.
- Failed query is not read as zero.

### 24.5 Missing Model Config

Cause:

- `OPENROUTER_API_KEY` missing.

Result:

- Worker returns setup-error verdict, renderable false.

### 24.6 Model Unreachable

Cause:

- OpenRouter/provider/network error.

Result:

- Worker returns non-renderable error containing `judgmentTarget()`.

### 24.7 Unparseable Model Output

Cause:

- Model returns no JSON object or malformed/truncated JSON.

Result:

- `unparseable` verdict.
- Worker may retry.

### 24.8 Rejected Judgment

Cause:

- Validator catches structure/grounding/tone/invention/cap/etc.

Result:

- `renderable: false`.
- Plating can still render FACTS-only atoms.
- UI can show validator findings.

Important framing:

- A rejected judgment is a successful safety outcome, not necessarily an outage.

## 25. Why This File Structure Helps

The codebase separates concerns clearly:

- `lib/context/*`: how Arka reads the modeled business.
- `lib/facts/*`: deterministic assembly of facts from graph/query layer.
- `lab/skills/*`: model behavior instructions.
- `lab/recipes/*`: output/product structure.
- `lib/agents/worker.ts`: only place that asks the model for structured judgment.
- `lib/lab/validate.ts`: safety gate.
- `lib/agents/render.ts`: converts validated/partially validated result into render plan.
- `components/plated/*`: pure UI rendering of atoms.
- `lib/agents/subagents/*`: specialized follow-up fact assembly.
- `agent/*`: separate Eve assistant surface.

This lets the team change behavior in skills, structure in recipes, data assembly in facts, validation in one gate, and UI rendering in plated atoms without mixing responsibilities.

## 26. How To Add A New Workflow Agent

Likely steps:

1. Ensure Context Intelligence has a context graph for the workflow.
2. Add/confirm workflow alias in `lib/context/workflows.ts`.
3. Add a facts assembler, e.g. `lib/facts/<workflow>.ts`.
4. Add skill file in `lab/skills/<workflow-surface>.SKILL.md`.
5. Add recipe file in `lab/recipes/<workflow>.surface.recipe.json`.
6. Ensure skill frontmatter points to recipe.
7. Add binding in `lib/agents/workflow-agent.ts`:

```ts
workflowName: {
  surfaceSkill: "<skill-name>",
  assemble: async (graph) => assembleWorkflowFacts(graph),
}
```

8. Add atom resolvers in `lib/agents/render.ts` if recipe names new atoms.
9. Add React atom components in `components/plated/atoms.tsx`.
10. Add/extend validator rules if the new workflow has special grounding constraints.
11. Add fixtures/expected cases and run `npm run bench`.

## 27. How To Add A New Specialist

1. Create `lib/agents/subagents/<name>.ts`.
2. Export a `Specialist` with:
   - `name`
   - `thickness`
   - `purpose`
   - `assemble(input)`
   - optional `brief(input, facts)`
3. Call `register(specialist)` at the bottom.
4. Add matching skill: `lab/skills/<name>.SKILL.md`.
5. Add matching or frontmatter-paired recipe in `lab/recipes`.
6. Import the file in `lib/agents/workflow-agent.ts` so registration side effect runs.
7. Add route in `ROUTES` or adjust `routeFor()`.
8. Add atom resolvers/components if recipe uses new atoms.
9. Test with `npm run subagent`.

## 28. Things To Emphasize In The Founder/Team Deep Dive

The important technical story:

- We are not building a generic chatbot dashboard.
- We are building a bounded agentic operating layer.
- The model is not trusted with computation.
- The semantic/model layer owns numbers.
- Recipes lock structure.
- Skills encode judgment procedure.
- Validator rejects model drift before UI.
- Plating renders figures even when words are withheld.
- Specialists are routed from product context, not from an open-ended chat prompt.

Short verbal explanation:

```text
When Arka opens the Revenue agent path, it resolves the workflow's context graph,
assembles deterministic Revenue FACTS, loads the Revenue skill and bridge recipe,
asks the model only for structured judgment, validates that judgment against FACTS
and RECIPE, then plates the validated result into React atoms. If any layer is
missing or unsafe, the system returns a visible state instead of inventing data.
```

## 29. Open Questions / Known Architectural Gaps

Based on current code:

- Only Revenue is bound in `lib/agents/workflow-agent.ts`.
- Activation is modeled in the broader UI but not bound to the workflow-agent path.
- The Atlas top orchestrator described in project context is not implemented yet.
- Guardrails currently support only nominal/critical because the graph authors one threshold and no warn band.
- Local workflow agent uses OpenRouter; live backend skills also exist through the MCP mirror, so be clear which path is being discussed.
- Deepen panel Eve assistant is tool-aware and scoped, but not the same as validator-gated worker output.
- Some live sections may be empty when warehouse-backed insight queries fail even if finalized context graphs still answer.

## 30. Quick File Reference

Most important files to read first:

1. `PROJECT-CONTEXT.md`
2. `lib/agents/workflow-agent.ts`
3. `lib/agents/worker.ts`
4. `lib/lab/validate.ts`
5. `lib/facts/revenue.ts`
6. `lab/skills/revenue-surface.SKILL.md`
7. `lab/recipes/revenue.surface.recipe.json`
8. `lib/agents/render.ts`
9. `components/JudgedReading.tsx`
10. `components/plated/PlatedSurface.tsx`
11. `components/plated/atoms.tsx`
12. `lib/agents/specialists.ts`
13. `lib/agents/subagents/deeper-why.ts`
14. `components/DeepenPanel.tsx`
15. `agent/agent.ts`
