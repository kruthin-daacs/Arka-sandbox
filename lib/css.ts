import type { CSSProperties } from "react";

/**
 * The prototype carried ~440 inline `style="a:b;c:d"` attributes. Rewriting each
 * one as a JSX object literal by hand is where a visual port silently drifts, so
 * instead we keep the original CSS text verbatim and parse it into a style
 * object here. Results are cached, so a given declaration string is parsed once
 * for the lifetime of the process.
 */
const cache = new Map<string, CSSProperties>();

function toCamel(prop: string): string {
  const p = prop.trim();
  // Custom properties (--x) pass through untouched; React supports them as-is.
  if (p.startsWith("--")) return p;
  // -webkit-foo -> WebkitFoo (capitalised leading vendor segment), foo-bar -> fooBar
  const camel = p.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());
  return p.startsWith("-") ? camel.charAt(0).toUpperCase() + camel.slice(1) : camel;
}

export function css(text: string): CSSProperties {
  const hit = cache.get(text);
  if (hit) return hit;

  const out: Record<string, string> = {};
  for (const decl of text.split(";")) {
    if (!decl.trim()) continue;
    const i = decl.indexOf(":");
    if (i === -1) continue;
    const prop = decl.slice(0, i);
    const value = decl.slice(i + 1).trim();
    // An interpolated value that resolved to nothing means "no declaration",
    // matching how the template engine dropped empty mustache bindings.
    if (!value) continue;
    out[toCamel(prop)] = value;
  }

  const frozen = out as CSSProperties;
  cache.set(text, frozen);
  return frozen;
}

/**
 * Tagged-template form, so ported markup reads almost exactly like the original:
 *
 *   style={s`display:flex;background:${bg}`}
 */
export function s(
  strings: TemplateStringsArray,
  ...values: Array<string | number | undefined | null>
): CSSProperties {
  if (values.length === 0) return css(strings[0]);
  let text = "";
  for (let i = 0; i < strings.length; i++) {
    text += strings[i];
    if (i < values.length) {
      const v = values[i];
      text += v === undefined || v === null ? "" : String(v);
    }
  }
  return css(text);
}
