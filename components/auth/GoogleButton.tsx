"use client";

import { useState } from "react";

import { s } from "@/lib/css";
import { GOOGLE_HOSTED_DOMAIN } from "@/lib/auth/domain";
import { createClient } from "@/lib/supabase/client";

/** Google's brand mark, inline so the strict-CSP artifact rules still hold. */
function GoogleMark() {
  return (
    <svg width="17" height="17" viewBox="0 0 18 18" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.91c1.7-1.57 2.69-3.88 2.69-6.62Z"
      />
      <path
        fill="#34A853"
        d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.91-2.26c-.81.54-1.84.86-3.05.86-2.35 0-4.34-1.58-5.05-3.71H.96v2.33A9 9 0 0 0 9 18Z"
      />
      <path
        fill="#FBBC05"
        d="M3.95 10.71a5.41 5.41 0 0 1 0-3.42V4.96H.96a9 9 0 0 0 0 8.08l2.99-2.33Z"
      />
      <path
        fill="#EA4335"
        d="M9 3.58c1.32 0 2.51.45 3.44 1.35l2.58-2.59C13.46.89 11.43 0 9 0A9 9 0 0 0 .96 4.96l2.99 2.33C4.66 5.16 6.65 3.58 9 3.58Z"
      />
    </svg>
  );
}

/**
 * Starts Supabase's Google OAuth flow. Supabase redirects to Google, Google
 * returns to /auth/callback with a code, and that route exchanges it for a
 * session cookie.
 */
export function GoogleButton({ label, next }: { label: string; next?: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function signIn() {
    setBusy(true);
    setError(null);
    const supabase = createClient();
    const callback = new URL("/auth/callback", window.location.origin);
    if (next) callback.searchParams.set("next", next);

    /* `hd` pre-filters Google's account chooser to the company domain so people
       don't pick a personal account and get bounced. It travels as a query
       param, so it is a courtesy rather than a control — /auth/callback checks
       the email it actually gets back. */
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: callback.toString(),
        queryParams: GOOGLE_HOSTED_DOMAIN ? { hd: GOOGLE_HOSTED_DOMAIN } : undefined,
      },
    });

    if (error) {
      setError(error.message);
      setBusy(false);
    }
    // On success the browser is already navigating to Google.
  }

  return (
    <>
      <button
        type="button"
        onClick={signIn}
        disabled={busy}
        style={s`width:100%;display:flex;align-items:center;justify-content:center;gap:9px;background:var(--surface);color:var(--ink);border:1px solid var(--border);border-radius:11px;padding:11px;font-size:14px;font-weight:600;cursor:${busy ? "wait" : "pointer"};opacity:${busy ? "0.7" : "1"}`}
      >
        <GoogleMark />
        {busy ? "Redirecting…" : label}
      </button>
      {error && (
        <div style={s`margin-top:10px;font-size:13px;color:var(--neg)`} role="alert">
          {error}
        </div>
      )}
    </>
  );
}
