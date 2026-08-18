/**
 * Chart kinds and grains, re-exported from da-insight-sdk.
 *
 * These were mirrored here by hand until 2026-08-17, because importing
 * da-insight-sdk@1.0.46 crashed the app: its `dist` inlined a copy of React 18's
 * JSX runtime, so every element it made carried `Symbol.for('react.element')`
 * where React 19 wants `Symbol.for("react.transitional.element")`, and merely
 * evaluating the bundle read `ReactCurrentDispatcher`, which React 19 removed.
 *
 * The cause was one line of the SDK's rollup config. `external: ["react",
 * "react-dom"]` is matched by exact string, and `tsconfig` sets
 * `jsx: "react-jsx"`, so TypeScript emitted imports of `react/jsx-runtime` — a
 * specifier that list does not cover, leaving node-resolve to bundle it. The fix
 * (in the SDK repo) is `external: [/^react($|\/)/, /^react-dom($|\/)/]`, which
 * keeps every react subpath on the host app's single React instance.
 *
 * So this file no longer mirrors anything — it re-exports the SDK's own enums
 * and holds only the two mappings that are Arka's, not the SDK's: how a context
 * graph's `cadence` becomes a grain, and how many days a grain spans.
 */
export { ChartTypes, TimeGrain, TimeGrainAPIKey } from "da-insight-sdk";

import { TimeGrain } from "da-insight-sdk";

/**
 * Days per grain — how a time RANGE becomes a period count.
 *
 * The SDK has this as `TimeGrainOffset`, but does not export it from the package
 * root, so it is restated here. Keep the two in step.
 */
export const GRAIN_DAYS: Record<TimeGrain, number> = {
  [TimeGrain.DAILY]: 1,
  [TimeGrain.WEEKLY]: 7,
  [TimeGrain.MONTHLY]: 30,
};

/** Cadence, as a context graph declares it, to a grain. */
export function grainFor(cadence: string | null): TimeGrain {
  switch ((cadence ?? "").toLowerCase()) {
    case "daily":
      return TimeGrain.DAILY;
    case "weekly":
      return TimeGrain.WEEKLY;
    default:
      return TimeGrain.MONTHLY;
  }
}
