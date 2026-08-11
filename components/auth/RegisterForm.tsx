"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { s } from "@/lib/css";
import { DOMAIN_LABEL, DOMAIN_MESSAGE, isAllowedEmail } from "@/lib/auth/domain";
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

/** New accounts land on Atlas, which is where the first-run teaching header lives. */
const FIRST_RUN_LANDING = "/atlas?welcome=1";

export function RegisterForm() {
  const router = useRouter();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [checkEmail, setCheckEmail] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    // Refuse here so nobody creates an account they could never sign into.
    if (!isAllowedEmail(email)) {
      setError(DOMAIN_MESSAGE);
      return;
    }
    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    setBusy(true);
    setError(null);

    const supabase = createClient();
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: { full_name: name },
        emailRedirectTo: new URL(
          `/auth/callback?next=${encodeURIComponent(FIRST_RUN_LANDING)}`,
          window.location.origin,
        ).toString(),
      },
    });

    if (error) {
      setError(error.message);
      setBusy(false);
      return;
    }

    // With "Confirm email" on (the Supabase default) no session comes back and
    // the user must click the link first. With it off, they are signed in now.
    if (data.session) {
      router.replace(FIRST_RUN_LANDING);
      router.refresh();
      return;
    }

    setCheckEmail(true);
    setBusy(false);
  }

  if (checkEmail) {
    return (
      <AuthCard>
        <div style={s`font-size:19px;font-weight:700;letter-spacing:-.02em;color:var(--ink);margin-bottom:6px`}>
          Check your email
        </div>
        <div style={s`font-size:14px;color:var(--ink-2);line-height:1.5`}>
          We sent a confirmation link to <b>{email}</b>. Open it to finish setting up your
          account.
        </div>
        <div style={footerNote}>
          <Link href="/login" style={s`color:var(--accent);font-weight:600`}>
            Back to sign in
          </Link>
        </div>
      </AuthCard>
    );
  }

  return (
    <AuthCard>
      <form onSubmit={onSubmit}>
        <div style={s`display:flex;flex-direction:column;gap:11px`}>
          <label style={s`display:block`}>
            <span style={fieldLabel}>full name</span>
            <input
              type="text"
              required
              autoComplete="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Maya Okonkwo"
              style={fieldInput}
            />
          </label>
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
            <span style={s`display:block;font-size:13px;color:var(--ink-3);margin-top:5px`}>
              {DOMAIN_LABEL} accounts only.
            </span>
          </label>
          <label style={s`display:block`}>
            <span style={fieldLabel}>password</span>
            <input
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              style={fieldInput}
            />
            <span style={s`display:block;font-size:13px;color:var(--ink-3);margin-top:5px`}>
              At least 8 characters.
            </span>
          </label>
        </div>

        {error && <Notice kind="error">{error}</Notice>}

        <button type="submit" disabled={busy} style={primaryButton}>
          {busy ? "Creating account…" : "Create account →"}
        </button>
      </form>

      <OrRule />
      <GoogleButton label="Continue with Google" next={FIRST_RUN_LANDING} />

      <div style={footerNote}>
        Already have an account?{" "}
        <Link href="/login" style={s`color:var(--accent);font-weight:600`}>
          Sign in
        </Link>
      </div>
    </AuthCard>
  );
}
