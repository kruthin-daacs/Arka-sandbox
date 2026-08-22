"use client";

import { useEffect, useState } from "react";


export function useAnnotations(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const p = new URLSearchParams(window.location.search).get("annotations");
    setOn(p === "1" || p === "true");
  }, []);
  return on;
}
