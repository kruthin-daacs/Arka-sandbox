# Editing skills

A skill is one YAML file. Change it, refresh the browser, the plan changes. No
build, no restart, no deploy.

## Where the files are

```
/Users/apple/DataActions/Context-Intelligence/app/skills/
  revenue.yaml      Accounting for Revenue     ← drives the Revenue plan
  review.yaml       Accounting for Activation  ← drives the Activation plan
  operate.yaml      Running Activation         ← the live operating screen
```

Those files are bind-mounted into the running service, so the file you edit is
the file the API reads. The service re-opens it on every request — there is no
cache to clear.

## The loop

1. Edit a `.yaml` file.
2. `cd ~/DataActions/Arka-Sandbox && node --env-file=.env.local tools/check-skill.mjs revenue`
3. Refresh the browser.

Step 2 is the one worth not skipping. Two mistakes are invisible on screen: a
`target:` naming something the graph doesn't declare, and an `atom:` the engine
won't run. Both draw as a normal beat and produce no numbers. The checker names
which it is, and prints what the graph *does* declare:

```
 4. ✗ summary ← driver_metrics[9]
     driver_metrics[9] is out of range — the graph declares 4
     (new_mrr, expanded_mrr, contracted_mrr, churned_mrr)
 6. ✗ funnel ← funnels[self_serve]
     this graph declares no funnels at all
```

Run it with no argument for a fast structural check of every skill; pass a name
to also run it for real, one warehouse query per step (~2s for six).

## What a step looks like

```yaml
  - question: "Which segment moved MRR?"   # what the plan beat says
    tier: surface                          # surface | deepening
    atom: contributor                      # which insight answers it
    target: goal_metric                    # what to point it at
    dimension: primary_dimension           # some atoms need one
```

`target` is an **index into the graph**, never a metric name. That is what keeps
one skill file working against any space:

| target | resolves on revenue to |
|---|---|
| `goal_metric` | `mrr` |
| `driver_metrics[0]` … `[3]` | `new_mrr`, `expanded_mrr`, `contracted_mrr`, `churned_mrr` |
| `guardrail_metrics[0]` … `[2]` | `nrr`, `grr`, `burn_multiple` |
| `input_lever_metrics[0]` … `[1]` | `active_paid_seats`, `arpu` |
| `primary_dimension` | `segment` |
| `funnels[NAME]` | **nothing — revenue declares no funnels** |

Atoms that run today: `summary`, `delta`, `trend`, `contributor`, `outliers`,
`variance`, `comparison`, `ranking`, `funnel`, `correlation`,
`metric_decomposition`, `dimension_decomposition`. `outliers`, `contributor` and
the decomposition atoms need a `dimension:`.

For a question the system genuinely can't answer yet, say so in the file rather
than leaving it out — the plan then shows the gap instead of hiding it:

```yaml
  - question: "Is this good — vs our benchmark?"
    tier: deepening
    atom: not_implemented
    reason: "needs a persisted target/benchmark data source — none exists today"
```

## Adding a skill for a workflow

A skill file **named after the workflow** is used by that workflow
automatically. `revenue.yaml` → the Revenue plan. Nothing else to wire.

A workflow with no file of its own falls back to `review.yaml`. That fallback is
why the Revenue plan used to ask six activation questions. `check-skill.mjs`
prints which skills are its own and which are borrowed, at the top.

## Two things to know about the current data

- **No step writes a conclusion.** `summary`, `delta`, `contributor` and
  `outliers` return figures only. A step with `reading: h1` asking for prose gets
  nothing, and the checker warns about it. Only `funnel` writes interpretations
  today — and revenue has no funnel.
- **`nrr` and `grr` fail** through the path skills use, though they compute fine
  elsewhere. A guardrail step on either will report an error. That's a service
  bug, not a bad skill file.

## Undo

Every edit is a file in a git repo on branch `local/integration`:

```
cd ~/DataActions/Context-Intelligence
git diff app/skills/          # what changed
git checkout app/skills/      # throw it away
```
