"use client";

import {
  Fragment,
  cloneElement,
  isValidElement,
  type ReactElement,
  type ReactNode,
} from "react";

import { s } from "@/lib/css";

/**
 * ms between two words landing. Paced to be read, not raced past: a sentence
 * arrives at roughly the speed someone composing it would produce it, which is
 * the point — this is Arka writing, not a string appearing.
 */
const STEP = 52;

/** How long a single word takes to resolve once its turn comes. */
const DUR = 320;

interface Counter {
  n: number;
}

/**
 * Wrap every word of a text node in its own span, staggered by position, and
 * leave everything else — elements, their props, their styling — exactly as it
 * was. This is what lets a crafted line keep its inline markup: the coloured
 * `.num` spans, the bolds, the buttons all survive; only the raw strings are
 * broken into words.
 */
function craft(
  node: ReactNode,
  c: Counter,
  step: number,
  delay: number,
): ReactNode {
  if (typeof node === "string") {
    /* Split on whitespace but keep it, so the original spacing (including the
       single spaces JSX inserts between expressions) is preserved verbatim. */
    return node.split(/(\s+)/).map((word, i) => {
      if (!word) return null;
      if (/^\s+$/.test(word)) return word;
      const at = delay + c.n++ * step;
      return (
        <span
          key={i}
          style={s`display:inline-block;animation:wordIn ${DUR}ms ease both;animation-delay:${at}ms`}
        >
          {word}
        </span>
      );
    });
  }

  if (typeof node === "number") return node;

  /* Keyed fragments: the children of a crafted line become a dynamic list, and
     the pieces that are not text (an inline <span className="num">, a <b>) have
     no key of their own to lend it. */
  if (Array.isArray(node))
    return node.map((n, i) => (
      <Fragment key={i}>{craft(n, c, step, delay)}</Fragment>
    ));

  if (isValidElement(node)) {
    const el = node as ReactElement<{ children?: ReactNode }>;
    if (el.props.children === undefined) return el;
    return cloneElement(
      el,
      undefined,
      craft(el.props.children, c, step, delay),
    );
  }

  return node;
}

/**
 * Prose that arrives as it is written.
 *
 * Arka composes the read on a surface and the beats of a plan; a block of text
 * that simply exists on load reads as a stored string, which is the one thing
 * these lines are not. Crafting them word by word says where they came from
 * without a spinner or a label.
 *
 * `key` matters at the call site: React reuses the element when only the text
 * changes, and the animation only replays on mount. Key by content when the
 * content can change in place.
 */
export function Crafted({
  children,
  delay = 0,
  step = STEP,
  caret = true,
}: {
  children: ReactNode;
  /** ms before the first word lands — used to sequence one line after another. */
  delay?: number;
  step?: number;
  caret?: boolean;
}) {
  const c: Counter = { n: 0 };
  const body = craft(children, c, step, delay);
  const total = delay + c.n * step;

  return (
    <span className="crafted" style={s`display:inline`}>
      {body}
      {caret && (
        <span
          className="crafted-caret"
          /* Blinks for as long as words are still landing, then holds the
             final keyframe — opacity 0 — and stops taking up ink. */
          style={s`display:inline-block;width:2px;height:1em;margin-left:2px;vertical-align:-2px;background:var(--accent);animation:caretBlink 640ms linear ${Math.max(1, Math.ceil(total / 640))} both`}
        />
      )}
    </span>
  );
}
