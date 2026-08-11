"use client";

import { useEffect, useState } from "react";

/**
 * The prototype gated some UI on a `showAnnotations` prop — a design-review
 * overlay (the black meta strip, and the family/owner/status row on Atlas
 * cards), explicitly not product chrome. The export defaulted it off, so it
 * ships off here too and is opt-in per URL: ?annotations=1
 */
export function useAnnotations(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const p = new URLSearchParams(window.location.search).get("annotations");
    setOn(p === "1" || p === "true");
  }, []);
  return on;
}
