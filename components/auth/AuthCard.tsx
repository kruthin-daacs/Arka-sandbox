import type { ReactNode } from "react";

import { s } from "@/lib/css";

/** Shared shell for /login and /register — same card the prototype used. */
export function AuthCard({ children }: { children: ReactNode }) {
  return (
    <div style={s`min-height:100vh;display:flex;align-items:center;justify-content:center;background:var(--canvas);padding:24px`}>
      <div style={s`width:388px;max-width:100%;background:var(--surface);border:1px solid var(--border);border-radius:18px;box-shadow:var(--shadow-lg);padding:34px 32px 26px`}>
        <div style={s`display:flex;align-items:center;gap:11px;margin-bottom:24px`}>
          <div style={s`width:36px;height:36px;border-radius:10px;background:var(--ink);color:var(--surface);display:flex;align-items:center;justify-content:center;font-weight:800;font-size:19px;letter-spacing:-.02em`}>
            A
          </div>
          <div>
            <div style={s`font-weight:800;font-size:19px;letter-spacing:-.02em;color:var(--ink)`}>Arka</div>
            <div style={s`font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:var(--ink-2)`}>
              decision intelligence for operators
            </div>
          </div>
        </div>
        {children}
      </div>
    </div>
  );
}

export const fieldLabel = s`font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:var(--ink-2)`;

export const fieldInput = s`width:100%;margin-top:5px;background:var(--surface-2);border:1px solid var(--border);border-radius:9px;padding:10px 12px;font-size:14px;color:var(--ink);font-family:inherit`;

export const primaryButton = s`width:100%;margin-top:16px;background:var(--ink);color:var(--surface);border:none;border-radius:11px;padding:12px;font-size:14px;font-weight:700;cursor:pointer`;

export const footerNote = s`font-size:13px;color:var(--ink-2);text-align:center;margin-top:14px`;

/** Inline error / notice strip inside the card. */
export function Notice({ kind, children }: { kind: "error" | "info"; children: ReactNode }) {
  const fg = kind === "error" ? "var(--neg)" : "var(--pos)";
  const bg = kind === "error" ? "var(--neg-bg)" : "var(--pos-bg)";
  const bd = kind === "error" ? "var(--neg-bd)" : "var(--pos-bd)";
  return (
    <div
      role={kind === "error" ? "alert" : "status"}
      style={s`margin-top:14px;font-size:13px;line-height:1.45;color:${fg};background:${bg};border:1px solid ${bd};border-radius:9px;padding:9px 11px`}
    >
      {children}
    </div>
  );
}

/** "or" rule between the password form and the OAuth button. */
export function OrRule() {
  return (
    <div style={s`display:flex;align-items:center;gap:10px;margin:18px 0 14px`}>
      <span style={s`flex:1;height:1px;background:var(--border)`} />
      <span style={s`font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:var(--ink-3)`}>or</span>
      <span style={s`flex:1;height:1px;background:var(--border)`} />
    </div>
  );
}
