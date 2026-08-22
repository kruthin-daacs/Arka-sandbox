import Link from "next/link";

import { s } from "@/lib/css";

export default function NotFound() {
  return (
    <main style={s`min-height:100vh;display:grid;place-items:center;background:var(--bg);color:var(--ink);padding:32px`}>
      <section style={s`max-width:520px;width:100%;background:var(--surface);border:1px solid var(--border);border-radius:8px;padding:24px;box-shadow:var(--shadow-sm)`}>
        <div style={s`font-size:12px;font-weight:700;text-transform:uppercase;color:var(--ink-3);letter-spacing:.08em;margin-bottom:10px`}>
          Not found
        </div>
        <h1 style={s`font-size:24px;line-height:1.2;margin:0 0 10px;color:var(--ink)`}>
          This Arka view does not exist.
        </h1>
        <Link
          href="/surface"
          style={s`display:inline-flex;height:36px;align-items:center;border:1px solid var(--border);background:var(--sunk);color:var(--ink);border-radius:6px;padding:0 12px;font-weight:700;text-decoration:none`}
        >
          Open surface
        </Link>
      </section>
    </main>
  );
}
