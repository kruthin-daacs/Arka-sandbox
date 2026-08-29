# eve in Arka — how we use it, and what it is not doing for us

> **Scope.** This document covers **only** the eve framework: the parts of this
> repo that exist because `eve` is a dependency. The judgment tier
> (`lib/agents/*`, `lab/*`, the recipe/validator loop) is a *different* agent
> system that does not touch eve at all — see
> [AGENTIC-CODEBASE-DEEP-DIVE.md](AGENTIC-CODEBASE-DEEP-DIVE.md). The one thing
> the two share is `lib/agents/model.ts`, on purpose.

---

## 1. What eve is, in one paragraph

`eve` (Vercel, Apache-2.0, currently a **preview** under Vercel beta terms) is a
**filesystem-first framework for durable backend agents**. You do not construct an
agent in code and hand it a config object; you author a *directory*, and the
directory is the contract. Markdown for the parts a human reads as a spec,
TypeScript for the parts that need real types. eve compiles that directory into
inspectable artifacts under `.eve/`, runs the agent loop (model calls, tool
execution, compaction, checkpointing), and exposes it over a stable HTTP protocol
built around immutable session ids.

We are on **`eve@^0.38.3`**, installed from npm ([package.json:27](../package.json#L27)).

---

## 2. What we actually use — the honest inventory

eve offers ten authored directories. **We use four of them.** Being explicit about
the empty ones matters more than describing the full ones, because every absence
below is a decision someone could "helpfully" reverse.

| eve surface | authored location | do we use it? |
|---|---|---|
| `defineAgent` | [agent/agent.ts](../agent/agent.ts) | **yes** — 5 lines, model + context window |
| instructions | [agent/instructions/](../agent/instructions/) | **yes** — one static `.md`, one dynamic `.ts` |
| tools | [agent/tools/](../agent/tools/) | **yes** — 15 typed tools |
| channels | [agent/channels/eve.ts](../agent/channels/eve.ts) | **yes** — the built-in `eveChannel` with three auth strategies |
| React client | [components/DeepenPanel.tsx](../components/DeepenPanel.tsx) | **yes** — `useEveAgent()` |
| Next integration | [next.config.mjs](../next.config.mjs) | **yes** — `withEve(nextConfig)` |
| **skills/** | — | **no.** See §7 — "skill" means something else here |
| **subagents/** | — | **no.** Our specialists live in `lib/agents/subagents/` and are not eve subagents |
| **sandbox/ + workspace/** | — | **no.** Our agent never executes code or touches files |
| **hooks/** | — | **no** |
| **connections/** (MCP) | — | **no** — we reach the intelligence layer over plain REST, not MCP-from-eve |
| **schedules/** | — | **no** |
| **evals/** | — | **no** — our eval loop is `npm run bench`, a pure validator over fixtures |

The shape of that table is the story: **we use eve as a typed, durable,
tool-calling chat runtime with an HTTP protocol and a React hook — and nothing
else.** No sandbox, no filesystem, no code execution, no scheduling, no MCP, no
child agents. The blast radius of the eve agent is exactly the 15 tools in §5.

---

## 3. The agent definition

```ts
// agent/agent.ts
import { defineAgent } from "eve";
import { assistantModel, ASSISTANT_CONTEXT_WINDOW } from "@/lib/agents/model.ts";

export default defineAgent({
  model: assistantModel(),
  modelContextWindowTokens: ASSISTANT_CONTEXT_WINDOW,
});
```

Two fields. Both come from [lib/agents/model.ts](../lib/agents/model.ts), which is
the **only** place in the repo a provider is named.

- **Model:** `deepseek/deepseek-v4-flash-0731` via OpenRouter, pinned to BaseTen
  with `allow_fallbacks: false`, `temperature: 0`.
- **Why it imports rather than declares:** the eve assistant and the judgment tier
  share `model.ts` **so the two cannot silently drift onto different backends** —
  which they would, the first time only one of them got updated.
- **`ASSISTANT_CONTEXT_WINDOW` is 131,072**, capped far below the model's 1.05M
  ceiling deliberately. eve's harness compacts against this number
  (`thresholdPercent`, 0.9 by default). On a hosted model compaction is not the
  binding constraint — cost is. A 1.05M window would mean paying to re-send a
  million tokens before eve ever considered summarising.
- **Everything else is eve's default harness**: default compaction, default
  built-in tool set, default step limits. We have not overridden any of it.

`temperature: 0` is load-bearing for debuggability: *an assistant that picks a
different tool for the same question twice cannot be debugged.*

---

## 4. Instructions — one static file, one dynamic resolver

eve reads `agent/instructions/` **non-recursively**, accepts both `.md` and `.ts`,
and applies static entries **in alphabetical order by filename**. We have exactly
two entries, and the alphabet happens to give us the order we want:

### 4a. `policy.md` — the standing contract (static, system role)

~135 lines, present on every model call. It encodes five things:

1. **Identity** — "the Arka assistant… ONE workspace's modelled business".
2. **Refuse by default.** This is the most unusual part of the prompt. The agent
   is instructed to refuse general knowledge, SaaS/finance theory, advice,
   opinions and predictions — *even when it is confident and the question seems
   harmless* — with **one exact sentence** and nothing else:
   > That is outside what this workspace models, so I have no data to answer it from.
3. **Grounding.** Every claim must trace to a tool result **from this turn**. A
   missing figure stays missing. Formatting a number is allowed (`36775.73` →
   `$36,775.73`); computing a new one is not.
4. **Formatting.** No Markdown emphasis, no dash bullets, no rules. The output
   lands in a product surface, not a chat client.
5. **Tool routing by question shape, not topic** — reproduced in §5.

It also carries two domain traps worth knowing: `reading` on a skill step is a
*pointer* (`reading: "h1"` → the sentence is at `data.h1_interpretation`), and
`pending: true` means **not built yet**, which is neither "failed" nor "zero".

### 4b. `scope.ts` — the dynamic scope line (`session.started`)

```ts
export default defineDynamic({
  events: {
    "session.started": async () => defineInstructions({ content: await scopeContent() }),
  },
});
```

This is our only use of eve's dynamic-capability system, and it resolves at
**`session.started`** — the cheapest point, because prompt caches are per-session
and a `turn.started` resolver would invalidate the cache every turn.

At session start it fans out five parallel reads against the Context Intelligence
layer (`listMetrics`, `listDecisions`, `listSkills`, `resolveWorkflows`,
`listAltitudes`) and composes a prompt block that states:

- the **exact metric names** this workspace models — "A question about anything
  not on this list is out of scope — including metrics that sound like these but
  are not on it";
- decision spaces with their context-graph ids;
- the altitude map (Financial / Company / Functional / Operational → workflows);
- declared skills and cadence.

**The failure path is the interesting one.** If the metric catalogue cannot be
read, the resolver does not degrade quietly — it emits instructions telling the
agent to *refuse every business question this turn and say the model is
unreachable*. An unreachable catalogue therefore produces a refusal, not an
answer from model memory. That is the whole reason this is a dynamic instruction
rather than a tool the model may or may not call.

Metrics are filtered by `inScope()` against the spaces the workflows actually
bind to, so an unbound space's metrics never enter the prompt.

---

## 5. Tools — 15 typed integrations

Every file in [agent/tools/](../agent/tools/) is `defineTool({ description,
inputSchema, execute })` with a **Zod** schema, and every one of them returns
through [lib/agents/tool_result.ts](../lib/agents/tool_result.ts) — `ok()`,
`fail(code, message)`, `contextFailure(result)` — so the model sees one result
envelope regardless of which tool it called.

| tool | what it does | writes? |
|---|---|---|
| `list_decisions` | every context graph — id, space, goal, cadence, dimensions, drivers | |
| `get_decision` | one graph in full, including computed `context_data` | |
| `list_altitudes` | top-down scope browsing (Financial → Operational) | |
| `describe_model` | every metric name; one metric's dimensions, grains, members | |
| `describe_semantic_model` | workspaces, entities, activities, metric definitions | |
| `manage_semantic_model` | create/delete entities, activities, metrics | **WRITES** |
| `list_atoms` | the atomic-insight catalogue + the `insight_type`s each answers | |
| `query_atom` | compute ONE atomic insight (delta, contributor, outliers, variance, funnel) | |
| `materialize_atom` | same, but persisted with an `instance_id` | **WRITES** |
| `atom_instances` | list / get / **delete** materialized instances | **DELETES** |
| `run_insight` | one metric over one window, optionally sliced | |
| `list_skills` | declared skills + cadence + step count | |
| `run_skill` | a whole declared skill — six ordered steps over the warehouse | |
| `revenue_movement` | the canonical answer for "How is MRR moving?" | |
| `out_of_scope` | optional logging for a refusal **already decided in prose** | |

Three properties of this tool set are deliberate and worth defending:

**Tool descriptions are routing instructions, not summaries.** They say when *not*
to use the tool ("Prefer this over `run_insight` when the question is 'why' or
'which part' rather than 'what was the number'"), and they name the tool you must
call first ("Call this BEFORE `run_insight` or `query_atom` so metric, dimension
and grain names are real ones rather than guesses"). The policy file repeats the
routing table by **question shape**:

```
"What was X?"                    → run_insight
"Why did X move?" / "which part" → query_atom
"How is MRR moving?"             → revenue_movement   (return its `answer` verbatim)
"How did the month go?"          → run_skill
unsure of a name                 → describe_model first
```

**The three write tools are fenced in prose, in both places.** Their descriptions
and the policy both say they may only fire on an explicit user request to
create / save / pin / delete. There is no eve approval policy configured — the
fence is the prompt. That is a known, accepted limitation: eve's own responsible-use
guidance recommends configuring approval for irreversible actions, and we have
not. It is tolerable here only because the three writes are scoped to model
metadata and saved insights inside one workspace.

**Tools repair the model's gaps instead of failing on them.** `query_atom` is the
clearest case: if the model omits a `dimension` that the chosen atom requires,
the tool resolves a default breakdown itself and returns a `dimension_note`
telling the model to say which slice the figures are by — rather than bouncing an
error the model would have to guess its way out of. Failures carry a typed code
(`UNSUPPORTED_INTENT`, `MISSING_CONTEXT`, `QUERY_FAILED`) plus a `hint`, and the
policy tells the agent that `{ error, hint }` means *unreachable*, not zero.

`run_skill` also flattens eve-visible output: it resolves the `reading` pointer
per step so the model receives the sentence rather than a pointer it might
misread.

---

## 6. Transport — channel, Next plugin, and the React hook

### The channel

```ts
// agent/channels/eve.ts
export default eveChannel({
  auth: [vercelOidc(), localDev(), placeholderAuth()],
});
```

The built-in eve channel with three auth strategies, tried in order: Vercel OIDC
(so the eve TUI and our Vercel deployments can reach a deployed agent), `localDev`
(open on localhost for `eve dev` and the REPL, ignored in production), and a
placeholder. **We have not written a custom channel**, and there is no Slack
channel.

### The Next plugin

```js
// next.config.mjs
export default withEve(nextConfig);
```

`withEve` mounts the eve HTTP protocol inside the Next app and wires the compiler.
The client resolves an agent host of `/eve/agents/<name>` (or the default host for
the single root agent), so eve's routes live under **`/eve/...`** — outside
`app/api/`. Nothing in `app/api/` is an eve route; those routes belong to the
other agent tier.

⚠️ **[middleware.ts](../middleware.ts) does not exempt `/eve`.** `PUBLIC_PATHS` is
`/login`, `/register`, `/auth`. With Supabase configured and `NEXT_PUBLIC_DEV_NO_AUTH`
off, eve's own routes go through the same Supabase gate as every page. That is
fine for the browser (the panel is already behind auth) but it is the thing to
check first if the eve TUI or a server-to-server caller gets redirected instead
of answered.

### Compiled artifacts

`.eve/` is **gitignored** and holds the dev runtime, not source:

```
.eve/dev-runtime/    snapshots + current.json (the compiled source snapshot in use)
.eve/traces/v1/      per-run traces
.eve/.workflow-data/ runs, steps, events, streams, waits, hooks, locks — the durability layer
.eve/next-dev-server.json
```

`.workflow-data/` is where eve's durability lives: a turn checkpoints into it, so a
run survives a restart. We get that for free and do not configure it.

### The React client

```tsx
const agent = useEveAgent();
agent.send(text); agent.data.messages; agent.status; agent.error;
```

Used in exactly one place — [DeepenPanel.tsx](../components/DeepenPanel.tsx) — and
three details there are load-bearing:

1. **The panel is keyed on the selected block.**
   ```tsx
   {app.selectedBlock && <DeepenPanel key={app.selectedBlock} />}
   ```
   `useEveAgent` owns its session. Remounting ends the thread with the subject.
   Without the key, a thread about the movement block would keep answering
   questions about the goal — same session, silently wrong subject.

2. **Every question carries its subject.** There is no way to ask without first
   selecting a block, so the panel can always prepend a scope preamble wrapped in
   `<<scope>>…<</scope>>` and strip it back out when rendering the user's own
   message. Since 2026-08-19 the assistant has no standalone panel and the top-bar
   💬 button is gone — that is intent, not a gap.

3. **The ungrounded marker is a fact about the transcript, not a model claim.**
   ```ts
   const usedTools = message.parts.some(p => p.type !== "text" && p.type.includes("tool"));
   const ungrounded = message.role !== "user" && hasText && !usedTools;
   ```
   An assistant turn with text and no tool part gets `⚠ no data read for this
   answer`. It **does not depend on the model complying** with anything. It marks
   rather than hides, because the turn may be a legitimate greeting.

That marker is the seam between the panel's two answer paths, which are kept
visually apart on purpose because only one of them is incapable of inventing:

| | how it answers | can it invent a number? |
|---|---|---|
| **chip** | runs one named atom against the intelligence layer | **no** — no model involved |
| **textbox** | the eve agent, tools into the same layer | yes — and it is marked when it does |

---

## 7. Three name collisions to keep straight

These bite everyone once.

**"skill".** Three different things wear this name in this repo, and **none of the
three is an eve skill** (`agent/skills/` does not exist):
- a **declared skill** in the Context Intelligence layer — a named, ordered
  reading procedure the `run_skill` tool executes over the warehouse;
- a **`lab/skills/*.SKILL.md`** file — the prompt half of a recipe pair for the
  judgment tier, which never goes near eve;
- eve's own on-demand `load_skill` mechanism, which we do not use.

**"subagent".** `lib/agents/subagents/{review,focus,deeper-why}.ts` are
*specialists* of the judgment tier, spawned by `lib/agents/specialists.ts` through
`runWorker` on the Vercel AI SDK. They are **not** eve subagents and eve knows
nothing about them.

**"agent" (the directory).** `agent/` contains six one-line re-export shims —
`orchestrator.ts`, `planner.ts`, `router.ts`, `state.ts`, `validators.ts`,
`response_composer.ts` — that simply re-export from `lib/agents/`. They exist for
import ergonomics. eve's authored surface is only the filenames it recognises
(`agent.ts`, `instructions/`, `tools/`, `channels/`, …); those six files are inert
as far as eve is concerned. Do not read `agent/orchestrator.ts` as "the eve agent's
orchestrator" — it is the *other* system's.

---

## 8. Operating notes

**Required environment.** `OPENROUTER_API_KEY` — there is no local model path
(Ollama was removed on 2026-08-19 so there is exactly one backend to reason
about). Without it the eve assistant fails with a stated reason.
`CONTEXT_MCP_URL` + `CONTEXT_WORKSPACE_ID` are what the tools *and* the
`session.started` scope resolver read; without them a session starts in its
refuse-everything state.

**Overrides**, all optional: `AGENT_ASSISTANT_MODEL` (defaults to the judgment
model), `AGENT_PROVIDER_ORDER` (default `BaseTen`), `AGENT_ALLOW_FALLBACKS=1`,
`AGENT_ASSISTANT_CONTEXT` (default 131072).

**Where to change behaviour** — in descending order of how often it is the right
file:

| you want to change | edit |
|---|---|
| what it refuses, tone, tool routing by question shape | `agent/instructions/policy.md` |
| what counts as in scope at session start | `agent/instructions/scope.ts` |
| when the model picks a tool | that tool's `description` in `agent/tools/` |
| what a tool returns or repairs | that tool's `execute` |
| model, provider, temperature, context window | `lib/agents/model.ts` (**shared with the judgment tier**) |
| compaction, step limits, harness behaviour | `agent/agent.ts` — currently all default |

Almost every behavioural complaint about the assistant is a **markdown** fix, not
a TypeScript one. That is the point of the framework.

**Preview status.** eve is a Vercel preview product under beta terms; APIs and
behaviour may change before GA. Pinning is `^0.38.3`, so a minor bump can move
harness behaviour underneath us — worth reading the changelog on upgrade rather
than trusting the caret.

---

## 9. What the eve agent may and may not decide

The single most useful summary, and the thing to hand anyone about to modify it:

- It **may** decide which tool answers a question, in what order, and how to word
  a grounded answer.
- It **may** decide to refuse — and refusing correctly means one fixed sentence
  with no tool call, because a refusal routed through a tool comes out as raw
  JSON on screen.
- It may **not** produce a figure that did not come back from a tool this turn.
- It may **not** compute a new metric, rescale a rate, or convert units.
- It may **not** treat an empty result as zero, or an error as zero.
- It may **not** write, save, pin or delete anything unless the user asked in so
  many words.

Every one of those is enforced by prose plus one transcript-level marker in the
UI. There is no eve approval gate and no output validator on this path — unlike
the judgment tier, which has both a recipe and a validator. That asymmetry is
intentional (the assistant writes prose about numbers it read; the judgment tier
writes numbers into a rendered surface) but it is the risk to state out loud when
someone proposes putting eve-assistant output anywhere other than the chat panel.
