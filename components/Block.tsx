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
