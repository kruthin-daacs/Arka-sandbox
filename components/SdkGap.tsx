"use client";

import { s } from "@/lib/css";
import { useAnnotations } from "@/lib/useAnnotations";

/**
 * Marks a visual that is still hand-rolled because da-insight-sdk cannot
 * represent it yet — a running list of what the SDK would need to cover before
 * this app can be fully standardized on it.
 *
 * Annotation-gated (?annotations=1), like every other review overlay in this
 * app: this is a note to whoever is extending the SDK, not product chrome.
 * `reason` is the gap itself, and lands in the title attribute so hovering the
 * badge says what is missing rather than just that something is.
 */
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
