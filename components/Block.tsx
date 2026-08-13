"use client";

import type { CSSProperties, MouseEvent, ReactNode } from "react";

import { useApp } from "@/lib/store";

/**
 * A selectable block.
 *
 * Anything Arka states is something you can ask about, so every card on a
 * surface and every row in a thread is a block: click it and the deepening
 * panel opens against it. Previously only the goal card and the churn line
 * carried that affordance, which taught people that most of the screen is
 * inert.
 *
 * Selection is drawn, not implied — the ring is the same on every block, so
 * "this is what I'm asking about" reads identically wherever you are.
 */
export function Block({
  id,
  title,
  style,
  className,
  children,
}: {
  /** Stable key for the block — also the lookup into the deepen recipes. */
  id: string;
  /** What the panel calls it, for blocks with no written-up recipe yet. */
  title: string;
  style: CSSProperties;
  /** Hover rules live in globals.css, so a block can still carry one. */
  className?: string;
  children: ReactNode;
}) {
  const app = useApp();
  const selected = app.selectedBlock === id;

  /* A block is a container of controls, and sometimes of smaller blocks.
     Clicking the action inside it must do the action, and clicking a block
     inside it must select that one — so a click is ours only if no interactive
     element and no nearer block claimed it first. */
  const onClick = (e: MouseEvent<HTMLDivElement>) => {
    const t = e.target as HTMLElement | null;
    if (!t) return;
    if (t.closest("button,a,input,select,textarea,[data-no-select]")) return;
    if (t.closest("[data-block]")?.getAttribute("data-block") !== id) return;
    app.onSelectBlock(id, title);
  };

  return (
    <div
      data-block={id}
      className={className}
      onClick={onClick}
      style={{
        ...style,
        cursor: "pointer",
        /* Magenta, per the design file: selecting a block is the gesture that
           starts something — a question of your own against what Arka stated —
           so it carries the make hue rather than the navigation accent. */
        ...(selected
          ? {
              borderColor: "var(--make)",
              boxShadow: "0 0 0 3px var(--make-bg)",
            }
          : null),
      }}
    >
      {children}
    </div>
  );
}
