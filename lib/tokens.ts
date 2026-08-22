import type { Severity } from "./types";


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

export const TONE = {
  up: "var(--pos)",
  down: "var(--neg)",
  flat: "var(--ink-2)",
  neutral: "var(--ink)",
} as const;


export const MARK: Record<string, string> = {
  accent: "var(--accent)",
  positive: "var(--pos-dot)",
  negative: "var(--neg-dot)",
  caution: "var(--caution-dot)",
  neutral: "var(--ink-3)",
  base: "var(--mark-base)",
  flat: "var(--mark-flat)",
};


export const SEGMENT_MARK = ["var(--seg-1)", "var(--seg-2)", "var(--seg-3)"] as const;

export const DELTA_STYLE = {
  worst: { fg: "var(--neg)", bg: "var(--neg-bg)", bd: "var(--neg-bd)" },
  held: { fg: "var(--ink-2)", bg: "var(--fill)", bd: "var(--border)" },
  base: { fg: "var(--ink-2)", bg: "var(--surface-2)", bd: "var(--border-2)" },
} as const;
