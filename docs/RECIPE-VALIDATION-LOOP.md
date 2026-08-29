# Recipe Validation Loop

Purpose: let Kruthin validate Revenue workflow recipe variations before handoff, without opening the door to dynamic/free-text recipe editing.

## Boundary

Recipes operate inside the semantic model. They can reorder modeled questions or swap to atoms that already exist, but they cannot invent unsupported metrics, dimensions, questions, or visualizations.

Today, recipe creation is predefined and file-backed. User tweaking belongs to a future studio layer.

## Files

Baseline recipe:

- `lab/recipes/revenue.surface.recipe.json`

Variant recipes:

- `lab/recipes/variants/revenue.surface.movement-first.recipe.json`
- `lab/recipes/variants/revenue.surface.trend-first.recipe.json`
- `lab/recipes/variants/revenue.surface.action-check.recipe.json`

Expected outputs:

- `lab/expected/revenue/2025-06.judgment.json`
- `lab/expected/revenue/variants/2025-06.movement-first.judgment.json`
- `lab/expected/revenue/variants/2025-06.trend-first.judgment.json`
- `lab/expected/revenue/variants/2025-06.action-check.judgment.json`

Each expected output can declare:

```json
{
  "_facts": "lab/fixtures/revenue/2025-06.facts.json",
  "_recipe": "lab/recipes/variants/revenue.surface.movement-first.recipe.json"
}
```

`npm run bench` reads this metadata and validates the judgment against the declared recipe.

## Current Variants

- `movement-first`: renders operation and flag before standing.
- `trend-first`: renders standing, then forward/trend read, then movement.
- `action-check`: renders act before flag to prove an empty act slot can move earlier without inventing work.

All three variants intentionally keep the same slots and atoms as the baseline. This proves recipe order changes flow through plating before we test new modeled questions or new atoms.

## Validation Commands

Run after every recipe or expected-output change:

```bash
npm run contracts
npm run trace
npm run bench
```

Use `trace` on a specific variant:

```bash
npm run trace -- revenue-surface lab/fixtures/revenue/2025-06.facts.json lab/expected/revenue/variants/2025-06.movement-first.judgment.json
```

What these prove:

- `contracts`: skill/recipe pairing, render order, atom resolver coverage, React component coverage.
- `trace`: facts summary, recipe source, validator verdict, and plating order for one fixture.
- `bench`: all expected and broken judgments validate against their declared recipes.

## Adding A Recipe Variant

1. Add a recipe JSON under `lab/recipes/variants/`.
2. Keep it inside the semantic model boundary.
3. Use only atoms that already exist in `lib/agents/render.ts` and `components/plated/atoms.tsx`.
4. Add an expected judgment under `lab/expected/revenue/variants/`.
5. Set `_facts` and `_recipe` in the expected judgment.
6. Run `npm run contracts`.
7. Run `npm run trace -- revenue-surface <facts> <expected-judgment>`.
8. Run `npm run bench`.

## Adding A New Question

Do not add free-text questions yet.

For a new predefined question, confirm three things first:

- Semantic scope: the metric/dimension/window exists in the semantic model.
- Analytical intent: the question maps to a supported insight type or deterministic FACTS field.
- Rendering atom: the UI atom exists, or a new atom is intentionally added first.

If any one of those is missing, the recipe should not include the question yet.

