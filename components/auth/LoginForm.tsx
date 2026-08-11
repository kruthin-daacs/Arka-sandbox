"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";

import { s } from "@/lib/css";
import {
  DOMAIN_ERROR_PARAM,
  DOMAIN_ERROR_VALUE,
  DOMAIN_LABEL,
  DOMAIN_MESSAGE,
  isAllowedEmail,
} from "@/lib/auth/domain";
import { createClient } from "@/lib/supabase/client";
import {
  AuthCard,
  Notice,
  OrRule,
  fieldInput,
  fieldLabel,
  footerNote,
  primaryButton,
} from "./AuthCard";
import { GoogleButton } from "./GoogleButton";

export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = params.get("next") || "/surface";

  /* The middleware and the OAuth callback both bounce outside accounts back
     here with ?error=domain; without this the rejection would be silent. */
  const bounced = params.get(DOMAIN_ERROR_PARAM);
  const bounceMessage =
    bounced === DOMAIN_ERROR_VALUE ? DOMAIN_MESSAGE : bounced || null;

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(bounceMessage);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();

    // Says no before the round trip. The server check is the one that counts.
    if (!isAllowedEmail(email)) {
      setError(DOMAIN_MESSAGE);
      return;
    }

    setBusy(true);
    setError(null);

    const supabase = createClient();
    const { error } = await supabase.auth.signInWithPassword({ email, password });

    if (error) {
      setError(error.message);
      setBusy(false);
      return;
    }

    // refresh() so the server layout re-reads the new session cookie.
    router.replace(next);
    router.refresh();
  }

  return (
    <AuthCard>
      <form onSubmit={onSubmit}>
        <div style={s`display:flex;flex-direction:column;gap:11px`}>
          <label style={s`display:block`}>
            <span style={fieldLabel}>work email</span>
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={`you${DOMAIN_LABEL.split(" or ")[0]}`}
              style={fieldInput}
            />
          </label>
          <label style={s`display:block`}>
            <span style={fieldLabel}>password</span>
            <input
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              style={fieldInput}
            />
          </label>
        </div>

        {error && <Notice kind="error">{error}</Notice>}

        <button type="submit" disabled={busy} style={primaryButton}>
          {busy ? "Signing in…" : "Sign in →"}
        </button>
      </form>

      <OrRule />
      <GoogleButton label="Continue with Google" next={next} />

      <div style={s`font-size:13px;color:var(--ink-3);text-align:center;margin-top:10px`}>
        {DOMAIN_LABEL} accounts only
      </div>

      <div style={footerNote}>
        New here?{" "}
        <Link href="/register" style={s`color:var(--accent);font-weight:600`}>
          Create an account
        </Link>
      </div>
    </AuthCard>
  );
}
