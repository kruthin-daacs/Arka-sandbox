/**
 * Number -> display string. Shared by the fixture generator and the runtime, so
 * a value formatted into mock/*.json is byte-identical to the same value
 * formatted from a live query. If these diverge, fixtures stop being a faithful
 * stand-in for the warehouse, which is the whole point of generating them.
 */

/** Money, unit chosen by magnitude: $1.24M, $863.7K, $412. */
export function money(v: number, opts: { signed?: boolean } = {}): string {
  const sign = opts.signed ? (v > 0 ? "+" : v < 0 ? "−" : "") : v < 0 ? "−" : "";
  const a = Math.abs(v);
  if (a >= 1_000_000) return `${sign}$${(a / 1_000_000).toFixed(2)}M`;
  if (a >= 1_000) return `${sign}$${(a / 1_000).toFixed(1)}K`;
  return `${sign}$${Math.round(a)}`;
}

/** A percentage already expressed as 0-100. */
export function pct(v: number, dp = 1): string {
  return `${v.toFixed(dp)}%`;
}

/** Percentage-point movement, e.g. +1.4pp / -8pp. */
export function pp(v: number, dp = 1): string {
  const sign = v > 0 ? "+" : v < 0 ? "−" : "";
  return `${sign}${Math.abs(v).toFixed(dp)}pp`;
}

/** A count with thousands separators, matching the funnel's "1,770". */
export function count(v: number): string {
  return Math.round(v).toLocaleString("en-US");
}

/** Growth as a signed percentage, e.g. +18.6%. */
export function growth(v: number, dp = 1): string {
  const sign = v > 0 ? "+" : v < 0 ? "−" : "";
  return `${sign}${Math.abs(v).toFixed(dp)}%`;
}
