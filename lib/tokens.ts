import type { Severity } from "./types";

/**
 * Presentation tokens. These are `var(--x)` references, resolved by the palette
 * block in app/globals.css — so retuning the product's colour means editing that
 * one block, not this file and not the components.
 *
 * Severity styling used to live in mock/severity.json. Colour is not data (a
 * real API would never return #B4342B), so it moved here; severity.json keeps
 * only the labels, which are.
 */
export interface SeverityStyle {
  dot: string;
  fg: string;
  bg: string;
  bd: string;
}

export const SEV_STYLE: Record<Severity, SeverityStyle> = {
  nominal: {
    dot: "var(--pos-dot)",
    fg: "var(--pos)",
    bg: "var(--pos-bg)",
    bd: "var(--pos-bd)",
  },
  watchful: {
    dot: "var(--caution-dot)",
    fg: "var(--caution)",
    bg: "var(--caution-bg)",
    bd: "var(--caution-bd)",
  },
  critical: {
    dot: "var(--neg-dot)",
    fg: "var(--neg)",
    bg: "var(--neg-bg)",
    bd: "var(--neg-bd)",
  },
};

/** Direction a number moved. Reserved strictly for data meaning. */
export const TONE = {
  up: "var(--pos)",
  down: "var(--neg)",
  flat: "var(--ink-2)",
  neutral: "var(--ink)",
} as const;

/**
 * Named fills for chart marks, referenced from mock data by key so the JSON
 * stays free of hex values.
 */
export const MARK: Record<string, string> = {
  accent: "var(--accent)",
  positive: "var(--pos-dot)",
  negative: "var(--neg-dot)",
  caution: "var(--caution-dot)",
  neutral: "var(--ink-3)",
  /** Bridge balances and flat movers — quantities, not judgements. */
  base: "var(--mark-base)",
  flat: "var(--mark-flat)",
};

/**
 * The three segments, darkest-first, for stacked composition bars. A segment's
 * share of a mover is a quantity, not a verdict, so these are graded neutrals —
 * the finding is over-indexing against the share of book, read off the bar.
 */
export const SEGMENT_MARK = ["var(--seg-1)", "var(--seg-2)", "var(--seg-3)"] as const;

/** How a funnel step's conversion moved between periods. */
export const DELTA_STYLE = {
  worst: { fg: "var(--neg)", bg: "var(--neg-bg)", bd: "var(--neg-bd)" },
  held: { fg: "var(--ink-2)", bg: "var(--fill)", bd: "var(--border)" },
  base: { fg: "var(--ink-2)", bg: "var(--surface-2)", bd: "var(--border-2)" },
} as const;
