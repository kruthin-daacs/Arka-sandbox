"use client";

import {
  Fragment,
  cloneElement,
  isValidElement,
  type ReactElement,
  type ReactNode,
} from "react";

import { s } from "@/lib/css";


const STEP = 52;

const DUR = 320;

interface Counter {
  n: number;
}


function craft(
  node: ReactNode,
  c: Counter,
  step: number,
  delay: number,
): ReactNode {
  if (typeof node === "string") {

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


export function Crafted({
  children,
  delay = 0,
  step = STEP,
  caret = true,
}: {
  children: ReactNode;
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

          style={s`display:inline-block;width:2px;height:1em;margin-left:2px;vertical-align:-2px;background:var(--accent);animation:caretBlink 640ms linear ${Math.max(1, Math.ceil(total / 640))} both`}
        />
      )}
    </span>
  );
}
