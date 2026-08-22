"use client";

import { s } from "@/lib/css";

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main style={s`min-height:100vh;display:grid;place-items:center;background:var(--bg);color:var(--ink);padding:32px`}>
      <section style={s`max-width:520px;width:100%;background:var(--surface);border:1px solid var(--border);border-radius:8px;padding:24px;box-shadow:var(--shadow-sm)`}>
        <div style={s`font-size:12px;font-weight:700;text-transform:uppercase;color:var(--neg);letter-spacing:.08em;margin-bottom:10px`}>
          Render failed
        </div>
        <h1 style={s`font-size:24px;line-height:1.2;margin:0 0 10px;color:var(--ink)`}>
          Arka could not draw this view.
        </h1>
        <p style={s`font-size:14px;line-height:1.55;margin:0 0 18px;color:var(--ink-2)`}>
          {error.message || "The app hit an unexpected rendering error."}
        </p>
        <button
          type="button"
          onClick={reset}
          style={s`height:36px;border:1px solid var(--border);background:var(--sunk);color:var(--ink);border-radius:6px;padding:0 12px;font-weight:700;cursor:pointer`}
        >
          Try again
        </button>
      </section>
    </main>
  );
}
