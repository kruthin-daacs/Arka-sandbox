"use client";

import type { CSSProperties, MouseEvent, ReactNode } from "react";

import { useApp } from "@/lib/store";


export function Block({
  id,
  title,
  style,
  className,
  children,
}: {
  id: string;
  title: string;
  style: CSSProperties;
  className?: string;
  children: ReactNode;
}) {
  const app = useApp();
  const selected = app.selectedBlock === id;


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

        // A selection ring drawn as an outline, not as borderColor. Callers pass
        // the `border` SHORTHAND, so adding a lone borderColor longhand here and
        // dropping it on deselect is the shorthand/longhand mix React warns
        // about. outlineOffset -1px lays the ring exactly over the existing
        // border, so this looks identical to recolouring it — and it preserves
        // each caller's own border style (some are dashed, some solid).
        ...(selected
          ? {
              outline: "1px solid var(--make)",
              outlineOffset: "-1px",
              boxShadow: "0 0 0 3px var(--make-bg)",
            }
          : null),
      }}
    >
      {children}
    </div>
  );
}
