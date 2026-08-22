"use client";

import { s } from "@/lib/css";
import { useAnnotations } from "@/lib/useAnnotations";


export function SdkGap({ label, reason }: { label: string; reason: string }) {
  const annotations = useAnnotations();
  if (!annotations) return null;

  return (
    <div
      title={reason}
      style={s`display:inline-block;margin-bottom:8px;font-size:11px;letter-spacing:.04em;text-transform:uppercase;color:var(--caution);background:var(--caution-bg);border:1px solid var(--caution-bd);border-radius:6px;padding:2px 7px;cursor:help`}
    >
      ⚠ custom — not da-insight-sdk ({label})
    </div>
  );
}
