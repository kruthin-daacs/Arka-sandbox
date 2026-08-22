# Agentic documentation + Miro board — what to put in them

Scope: the agent tier in this repo (`lib/agents/`, `agent/`, `lab/`). Written so
the doc set and the board can be built by different people without overlapping.

---

## The framing that makes this different from normal docs

Normal service documentation answers *what are the endpoints and params*. That is
the least useful thing to say about an agent, because the endpoint is trivial and
the risk is elsewhere.

**Agentic documentation has to answer five questions a service doc never asks:**

| # | question | if undocumented, what goes wrong |
|---|---|---|
| 1 | What is the agent **allowed to decide**? | someone "improves" it into producing figures |
| 2 | What happens when it is **wrong**? | a rejected judgment gets treated as an outage |
| 3 | What does a call **cost and take**? | the 93s thick path lands on a page load |
| 4 | How do I **change its behaviour**? | people edit TypeScript to fix a wording problem |
| 5 | How do I know it **got better**? | changes ship on vibes, regressions are invisible |

Everything below exists to answer one of those. If a proposed page doesn't, cut it.

---

# Part 1 — The document set

Six documents. `PROJECT-CONTEXT.md` already exists and covers the whole repo for a
fresh agent; these are the team-facing ones.

## 1. `AGENTS.md` — the operating contract  **(highest value, write first)**

The one page everyone reads. Should fit on two screens.

**Must contain:**

- **The invariant, stated first and alone:**
  > figures ← FACTS · structure ← RECIPE · words ← JUDGMENT
  > The AI never produces a number and never changes structure.
- **The MAY / MUST NOT table** — lifted from the SKILL boundaries, generalised:
  - MAY: fill declared slots · select one flag · set phrasing within voice rules
  - MUST NOT: produce or change a number · add/remove/reorder a slot or atom ·
    state a cause outside deeper-why · exceed the alarm the facts justify
- **The four bolt-ons** — Skill / Recipe / Tools / Validator, one line each, with
  the file path. This is the mental model; without it people think "the agent" is
  `worker.ts`.
- **Where judgment happens: exactly one place** — `lib/agents/worker.ts`. Say it
  as a rule, so a second call site reads as a violation rather than a feature.
- **What a failure looks like** — the four distinct modes and how each renders:
  no graph · no service · no model · rejected judgment. Emphasise:
  **a rejected judgment is a 200, not an error.**
- **Cost and latency table** — thin vs thick, with real numbers (~93s thick).
- **Link out** to the other five docs. Nothing else.

## 2. `SKILL-AUTHORING.md` — how to change behaviour without touching code

The highest-leverage doc after AGENTS.md, because it is the one that stops people
editing TypeScript to fix a wording problem.

**Must contain:**

- **The loop:** edit `lab/skills/<name>.SKILL.md` → `npm run worker <skill>` →
  read the verdict. No build, no restart, files are re-read per call.
- **The section rhythm every SKILL follows**, with why each exists:
  Boundary · Inputs (+ field-path table) · Judgment procedure per slot ·
  Salience rule · Voice & sharpening · Output contract · Worked example ·
  Never-do checklist.
- **How to write a `basis`** — must be a path into FACTS, never into the judgment.
  Include the real failure: a model once cited `subject.phrasing`, its own output,
  as evidence. That is why `basis_is_judgment` exists.
- **The field-path table is not documentation, it is the interface.** Anything not
  listed cannot be cited, so a missing row silently removes a capability.
- **Literal placeholders are a trap.** `trend[metric][]` in a path table got copied
  verbatim by the model into a basis. Write `trend[churned_mrr][]` and say
  "substitute the metric you mean".
- **Worked examples must be real.** One in this repo was factually wrong — it
  claimed churn led when the actual lead was `new_mrr` (−10,597 vs +3,154). A wrong
  worked example teaches the wrong judgment every single call.
- **The prompt is ordered stable-first for caching** — SKILL, then RECIPE, then
  FACTS. Adding varying content high in a SKILL costs money on every call.

## 3. `RECIPES.md` — the structure layer

Shorter. Aimed at whoever adds a new surface or thread.

- Recipe anatomy with a commented example: `slots[]`, `atoms`,
  `conditional_atoms` + `trigger`, `queries`, `cap`, `skill_fills`, `render_order`.
- **Recipes are workflow-agnostic** — `bridge.surface` serves revenue, pnl and
  expansion; only `{noun}` differs. Say this or people will fork one per workflow.
- **Triggers are a closed grammar, never `eval`.** Data from a file must not be
  executable. List the grammar so nobody proposes extending it casually.
- **Pairing is by frontmatter, not filename** — `input_schemas.recipe`.
- The atom registry: how to add an atom (resolver in `render.ts` + prop-only
  component in `plated/atoms.tsx`) and the rule that **atoms take props only** —
  no fetching, no formatting decisions of their own.

## 4. `EVAL.md` — how we know it got better

The doc most teams skip and most regret skipping.

- **`npm run bench` is the regression gate.** Pure Validator, no model, runs
  offline. Current baseline, which is the number a PR must not move:
  ```
  expected/revenue/2025-06   PASS    0 err  1 warn
  broken/every-violation     REJECT  19 err
  ```
- **Two fixture kinds and why both are needed:** a golden that must pass, and a
  deliberately-broken one that must be rejected *with a specific code list*. A
  validator that stops catching something fails silently otherwise.
- **`npm run worker -- --diff` compares judgment CALLS, not prose.** Phrasing is
  the model's; which mover led, whether concentration was unusual, which slot won
  the flag are the criteria's. Document that distinction — it is what makes the
  diff meaningful instead of noisy.
- **All 25 validator error codes**, grouped: structure · grounding · invention ·
  tone · forward-looking · flag · caps.
- **What is not covered:** no eval of *quality* of phrasing, no latency budget in
  CI, nothing exercises the live endpoint. Say so.

## 5. `RUNBOOK.md` — operating it

- Bring-up order: colima → Context-Intelligence → **`docker start ci_postgres`** →
  mirror :8083 → app.
- **The diagnostic ladder**, because the error surfaces at the wrong layer.
  `All connection attempts failed` from :8083 means look *down*:
  ```
  :8083 up? → :8090 up? → docker daemon? → colima runtime?
  ```
  Include that `colima list` can report `Running` while the runtime is dead —
  `colima status` is the honest check.
- **`ci_postgres` has no restart policy** and `context_intelligence_app` does. That
  asymmetry is why this recurs. One-line fix if you want it gone:
  `docker update --restart unless-stopped ci_postgres`.
- Repo hazards: `next build` and `next dev` share `.next`; `da-insight-sdk/dist` is
  hand-patched and needs backup + `--legacy-peer-deps` + checksum verify.
- **What a missing key looks like** so it isn't mistaken for an outage — every
  judgment tool returns a stated reason, not a 401 from inside the retry loop.

## 6. `decisions/` — ADRs, one file each

Short, dated, with the rejected option named. Six worth writing now:

| ADR | the decision | the thing to record |
|---|---|---|
| 001 | Judgment is separated from computation | the invariant, and what it buys |
| 002 | Recipe owns structure, locked | rejected: let the model choose sections |
| 003 | Validator rejects rather than warns | rejected: render with a caveat badge |
| 004 | DeepSeek v4 Flash on OpenRouter, pinned to BaseTen | the cache-read price table, 0.028 vs 0.070 |
| 005 | No local model path (Ollama removed 2026-08-19) | rejected: keep a dev fallback; cost was a second code path |
| 006 | Deepen panel absorbed the assistant | rejected: two "ask" panels; consequence: no subject-less question |

---

# Part 2 — The Miro board

**The board's job is not to repeat the docs.** Put on it only what prose holds
badly: flow, hierarchy, boundary, and decision points.

## The one convention that makes the board work

**Colour encodes determinism, and nothing else.**

- 🟦 **blue = deterministic** — query engine, recipe, validator, renderer, facts
- 🟨 **yellow = AI** — the three model calls, and only those
- ⬜ **grey = not built yet**
- 🟥 **red = known gap / blocked**

Every frame obeys it. The whole architecture is an argument about where AI is and
is not allowed, so a reader should be able to see that from across the room. If a
frame ends up mostly yellow, the frame is wrong.

## Frame 1 — The stack

Four stacked lanes with ports, left-to-right arrows:
`Arka :3000` → `mirror :8083` → `Context-Intelligence :8090` → `ClickHouse`.
Inside the backend lane, the sub-stack: semantic YAML → query layer → metric
engine → context graph → atomic insight library → MCP consumption layer.

Annotate: **"data comes from the semantic layer, never raw"** and
**"`da_mcp` is out of scope"** — the second prevents a recurring wrong turn.

## Frame 2 — The invariant  *(make this the biggest thing on the board)*

Three boxes, one line:

```
   FACTS   ──►  figures        🟦
   RECIPE  ──►  structure      🟦
   JUDGMENT ──► words          🟨
```

Under it, one sentence: *The AI never produces a number and never changes
structure.* This is the poster. Everything else is detail.

## Frame 3 — Agent hierarchy

```
                Atlas  ⬜ (does not exist yet)
                  │
          workflow agent  🟦  "department head" — one per workflow
                  │
     ┌────────────┼────────────┐
  review 🟨    focus 🟨    deeper-why 🟨
   thin         thin          thick
                  │
   shared deterministic services 🟦
   model registry · query engine · recipe library · renderer · validator
```

Note on the department-head box: **adding a workflow is one row in `BINDINGS`, not
a refactor.** That is the property the design is protecting.

## Frame 4 — One request, end to end  *(the sequence diagram)*

`openSurface(revenue)`, four numbered steps, colour-coded:

1. 🟦 load context graph — *per request, not cached*
2. 🟦 assemble FACTS — *code that may not fill a gap*
3. 🟦 load recipe pair — *skill + recipe, inseparable*
4. 🟨 judge → 🟦 validate → render

Callout: **three of four steps have no AI in them.** That is why it can be trusted
and why it is fast enough to sit on a page load.

## Frame 5 — Tap routing  *(decision tree)*

```
        tap
         │
   names a member? ──yes──► focus 🟨 thin
         │no
    ┌────┴──────────────────────┐
 flag/operation/goal/coming   period      act
        │                       │          │
   deeper-why 🟨 thick      review 🟨   ⬜ unrouted
```

Two callouts, both worth a sticky:
- **member wins over slot** — pointing at "Mid-market" in the movement block is a
  question about Mid-market. Backwards, and every segment click costs a minute.
- **`act` is deliberately unrouted**, not missing.

## Frame 6 — Thin vs thick

Side-by-side comparison cards:

| | thin (review, focus) | thick (deeper-why) |
|---|---|---|
| facts from | the surface FACTS on screen | live probes |
| model calls | 1 | 2 |
| latency | seconds | **~93s, blocking** |
| when | any tap | one tap behind the flag |

Show the thick sequence as three beats: **opening probes (chosen by code)** →
**theory + next-probe choice (model, from a fixed menu)** → **confirming probe**.
The sticky that matters: *the model never picks its own opening probes — it would
reach for the one that confirms what it already thinks.*

## Frame 7 — The judgment lifecycle  *(the loop, with the retry)*

```
SKILL 🟦 ─┐
RECIPE 🟦 ─┼─► model 🟨 ─► extract JSON 🟦 ─► VALIDATE 🟦 ─┬─ ok ──► render
FACTS 🟦 ─┘                                                 └─ reject ─► retry ×1
                                                                 (fed the validator's
                                                                  own findings)
```

Annotate the prompt order — SKILL (~4k, stable) / RECIPE (~700, stable) / FACTS
(varies) — and label it **"stable-first = cache-first"**. This frame is where the
BaseTen pin stops being an arbitrary config value.

## Frame 8 — What a surface is made of

Take the real revenue surface and explode one slot:

```
slot: operation
  question_voice   "What moved {noun} — and where?"     🟦 recipe
  atoms            waterfall · composition-split ·      🟦 recipe
                   entity-labels
  conditional      spread  IF facts.goal.variance_flagged  🟦 recipe
  queries          movements · by_segment · concentration  🟦 facts
  skill_fills      lead_mover · concentration ·          🟨 judgment
                   flag_candidate · phrasing
  basis            ← every fill cites FACTS paths        🟦 validator
```

One slot done properly teaches the whole model better than five done shallowly.

## Frame 9 — The gap board  🟥  *(the frame the team will actually use weekly)*

Two columns, because the fix is completely different:

**Blocked on data (no code will help)**
- no guardrail targets authored → `status` always null → **salience test 1 can
  never fire; every month reads calm**
- `act_candidates` always empty → `act` slot always empty
- `goal.target` null → no goal-vs-target

**Unbuilt (code)**
- **`Surface.tsx` does not call `/api/agents/surface`** ← top item
- no lifecycle/streaming on the 93s thick path
- `save.items` + materialized instances written, never read
- Atlas orchestrator does not exist

Put owners and dates on the stickies. The first column compounds — the skill
cannot get more interesting until guardrail targets exist, and a team that doesn't
see that spends weeks tuning prose instead.

## Frame 10 — Roadmap

Three columns: **now** (wire Surface.tsx, author guardrail targets) ·
**next** (streaming for thick, act candidates) ·
**later** (Atlas, second department head, read the saved instances).

---

## Build order

Docs: `AGENTS.md` → `SKILL-AUTHORING.md` → `EVAL.md` → `RUNBOOK.md` → `RECIPES.md`
→ ADRs.
Board: frames **2, 3, 5, 9** first — the invariant, the hierarchy, the routing, the
gaps. Those four carry most of the value; the rest is elaboration.

## Keep them honest

Both drift the moment the code moves. Three cheap defences:

- Every doc names the files it describes, so a rename breaks a grep, not just a
  reader.
- **`EVAL.md` quotes the bench baseline**, so a stale doc is a failing number
  rather than a wrong sentence.
- The board's gap frame gets reviewed at the same cadence as the sprint. A gap
  board nobody prunes becomes a wall of red that people stop reading.
