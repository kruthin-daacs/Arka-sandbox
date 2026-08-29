# Miro Board Content: Arka Agentic Flow

Two frames. Frame 1 is the PM narrative. Frame 2 is the engineering detail.
Paste each Mermaid block into a Miro diagram widget (Miro > Import diagram > Mermaid),
then add the panel text around it as text widgets / stickies.

Source of truth: docs/AGENTIC-CODEBASE-DEEP-DIVE.md (written from the tree 2026-08-24).

---

## FRAME 1 - "How the Revenue agent thinks" (PM narrative)

### 1a. The one-line contract (put this as a title panel, top-left, above the diagram)

    FACTS    -> figures
    RECIPE   -> structure
    JUDGMENT -> words

Sub-line: The model never computes a number and never changes the layout.
It only decides what matters and how to say it.

### 1b. Main flow diagram

```mermaid
flowchart TD
    A["PM opens the Revenue surface"] --> B["Resolve business context<br/>which decision graph is 'revenue'?"]
    B --> C["Assemble FACTS<br/>every number, period, mover,<br/>guardrail, segment share, gap"]
    C --> D["Load the Skill + Recipe pair<br/>SKILL = how a senior operator reasons<br/>RECIPE = the fixed slots to fill"]
    D --> E["Model writes JUDGMENT only<br/>which movement matters,<br/>what to flag, exact wording"]
    E --> F{"Validator gate"}
    F -->|"Passes"| G["Plate into UI atoms<br/>figures + words"]
    F -->|"Fails"| H["Retry once with the<br/>validator's findings"]
    H --> F
    F -->|"Fails again"| I["Render FACTS only<br/>numbers shown, words withheld"]
    G --> J["Judged surface on screen"]
    I --> J
    J --> K["PM taps a figure to go deeper"]
    K --> L["Route to a specialist"]
    L --> M["review<br/>what changed this period"]
    L --> N["focus<br/>how one account sits<br/>against the book"]
    L --> O["deeper-why<br/>why it moved,<br/>tested against a probe"]
    M --> P["Same Skill/Recipe/Validator/Plating<br/>machinery runs again"]
    N --> P
    O --> P
```

### 1c. "What the validator actually stops" (panel to the right of the diagram)

Heading: Four things the model is not allowed to do

- Invent a number. Every figure in the prose must trace back to FACTS.
  Catches "churn rose 42%" when 42 is nowhere in the data.
- Change the layout. It cannot add, remove, rename, or reorder a slot.
- Overstate the alarm. It cannot escalate tone to critical unless a guardrail
  is genuinely critical, and it cannot soften one that is.
- Talk about a target that was never set, or name an entity that is not a
  real act candidate.

Every judgment field must cite a `basis` path pointing into FACTS.
No citation, no render.

### 1d. "Why this matters" (panel, bottom - the PM takeaway)

- This is not a chatbot on a dashboard. It is a bounded operating layer.
- The semantic layer owns the numbers. The model is used for senior-operator
  judgment, nothing else.
- A rejected judgment is a successful safety outcome, not an outage - the
  surface degrades to figures-only instead of showing something wrong.
- Specialists are routed from product context (which figure you tapped),
  not from an open-ended chat prompt.

### 1e. Legend (small panel, use consistent colors across both frames)

- Green  = deterministic / trusted (context, FACTS, plating)
- Yellow = model judgment (the only non-deterministic step)
- Pink   = safety gate / failure state (validator, degraded render)

---

## FRAME 2 - "The wired path, file by file" (engineering detail)

### 2a. External stack (panel, top of frame)

    Arka Next.js app                :3000
      -> context_intelligence_mcp REST mirror   :8083
      -> Context-Intelligence FastAPI           :8090
      -> ClickHouse / semantic layer

Rule: Arka talks to the MCP mirror only. It never queries ClickHouse directly,
and there is no mock-data fallback.

### 2b. Detailed flow diagram

```mermaid
flowchart TD
    subgraph BOUNDARY["Context boundary - lib/context"]
        CB["client.ts<br/>single server-only HTTP boundary<br/>CONTEXT_MCP_URL + CONTEXT_WORKSPACE_ID<br/>returns failures as data, never throws"]
        WF["workflows.ts<br/>resolveWorkflows / loadWorkflowGraph<br/>alias revenue -> revenue_engine"]
    end

    subgraph ORCH["Orchestration - lib/agents"]
        WA["workflow-agent.ts<br/>openSurface(workflow, order?)<br/>BINDINGS: revenue only"]
        LIB["library.ts<br/>loadRecipePair(skillName)<br/>reads lab/skills/*.SKILL.md frontmatter"]
    end

    subgraph FACTS["Grounding - lib/facts"]
        FR["revenue.ts<br/>assembleRevenueFacts(graph)<br/>runInsight trend + contributor<br/>derives period, movement kind,<br/>segment shares, concentration"]
    end

    subgraph MODEL["Judgment - lib/agents"]
        WK["worker.ts<br/>runWorker: system = SKILL body,<br/>turn 1 = recipe + return skeleton,<br/>turn 2 = FACTS"]
        EX["extractJson()<br/>brace scanner, string/escape aware"]
        MD["model.ts<br/>OpenRouter, OPENROUTER_API_KEY<br/>default deepseek/deepseek-v4-flash-0731"]
    end

    subgraph GATE["Safety - lib/lab"]
        VAL["validate.ts<br/>validateJudgment({recipe, facts, judgment})<br/>-> Verdict {ok, errors, warnings}"]
    end

    subgraph OUT["Render"]
        RN["render.ts<br/>platingPlan()<br/>trigger grammar: facts.path == literal<br/>no eval - recipes are data"]
        UI["PlatedSurface.tsx + atoms.tsx<br/>via JudgedReading.tsx"]
    end

    CB --> WF
    WF -->|"contextGraphId + graph"| WA
    WA --> FR
    FR -->|"RevenueFacts"| WK
    WA --> LIB
    LIB -->|"{skill, spec, id}"| WK
    MD --> WK
    WK --> EX
    EX --> VAL
    VAL -->|"ok: true"| RN
    VAL -->|"ok: false, retries left"| WK
    VAL -->|"ok: false, exhausted"| RN
    RN --> UI

    WA -.->|"routeFor(slot, focus)"| SP["specialists.ts<br/>spawn(name, input)"]
    SP --> SUB["subagents/review.ts (thin)<br/>subagents/focus.ts (thin)<br/>subagents/deeper-why.ts (thick)"]
    SUB -->|"reuses the same worker + validator + plating"| WK
```

### 2c. Validator error taxonomy (table widget - this is the panel eng will care about most)

| Class | Checks | Error codes |
|---|---|---|
| Structural | slots match recipe exactly, fills declared, basis present | slot_missing, slot_unknown, slot_shape, fill_missing, fill_unknown, basis_absent, basis_malformed |
| Grounding | every basis path resolves into FACTS, not into another slot | basis_unresolved, basis_is_judgment |
| Number invention | scans prose numbers against all finite FACTS numbers (exact, percent-scaled, absolute) | number_invented |
| Flag | won_by present, slot declared unless calm, one_liner present | won_by_absent, flag_slot_unknown, flag_empty |
| Tone | cannot escalate without a real guardrail, cannot soften a critical one | tone_ungrounded, tone_exceeds, tone_softens |
| Target | no target/plan language when goal.target is unauthored | target_unauthored |
| Operation | lead_mover in movements, segment in base_by_segment, over_index >= 1.25 for "unusual" | lead_mover_unknown, segment_unknown, unusual_ungrounded, unusual_below_threshold |
| Coming | predictive mode requires FACTS.leading | predictive_without_leading (warn: forward_certainty) |
| Act | ranked list within recipe cap, entities from act_candidates | cap_exceeded, entity_invented |
| Gaps | FACTS.gaps non-empty | warning: facts_have_gaps |

### 2d. Failure modes (table widget - eight distinguished states, none of them a crash)

| Cause | Result |
|---|---|
| CONTEXT_MCP_URL / CONTEXT_WORKSPACE_ID missing | client.ts returns NOT_CONFIGURED |
| No decision matches the workflow alias | WorkflowMiss listing available graph names |
| MCP mirror or backend down / timeout | ApiFailure with hint |
| Warehouse compute fails | FACTS records a gap - a failed query is never read as zero |
| OPENROUTER_API_KEY missing | worker setup-error verdict, renderable false |
| Model unreachable | non-renderable worker result naming the judgment target |
| Model returns no parseable JSON | `unparseable` verdict, retry |
| Validator rejects | renderable false, FACTS-only atoms still plate |

### 2e. deeper-why probe sequence (small side diagram, optional)

```mermaid
flowchart LR
    A["Opening probes<br/>run in parallel"] --> B["by_segment<br/>contributor"]
    A --> C["trend"]
    A --> D["outliers"]
    B --> E["chooseTest()<br/>model picks one confirming probe<br/>falls back to prior_period"]
    C --> E
    D --> E
    E --> F["prior_period | variance<br/>control_chart | top_mover"]
    F --> G["investigation FACTS<br/>shape: investigation<br/>probe failures become gaps"]
    G --> H["worker with deeper-why<br/>skill + recipe"]
```

### 2f. Known gaps (sticky cluster, bottom-right - be honest about these in the walkthrough)

- Only `revenue` is bound in workflow-agent.ts. Activation is modeled in the
  UI but not bound to the agent path.
- The Atlas top-level orchestrator is described in project context but not
  implemented.
- Guardrails support only nominal/critical - the graph authors one threshold,
  no warn band.
- Two different "agents" exist in the repo: the validator-gated workflow agent,
  and the Eve chat assistant (agent/*, DeepenPanel). Only the first has the
  safety contract. Be explicit about which one you are discussing.
- Live backend skills also run through the MCP mirror, separate from the local
  OpenRouter judgment worker.

---

## Build notes for Miro

- Two frames side by side, Frame 1 left. Frame 1 should be readable standing
  back from the screen; Frame 2 is a read-close reference.
- Keep the color meaning identical across both frames (see legend 1e). The
  validator is the only pink node in Frame 1 - that is the point of the board.
- The retry edge and the "FACTS only" fallback edge are the two most important
  lines on Frame 1. Consider making them thicker or dashed so the eye finds them.
- Tables 2c and 2d are better as Miro table widgets than as diagram nodes.
