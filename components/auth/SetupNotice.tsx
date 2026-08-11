import { s } from "@/lib/css";

/**
 * Shown instead of the auth screens when Supabase credentials are missing, so a
 * fresh clone explains itself rather than throwing.
 */
export function SetupNotice() {
  return (
    <div style={s`min-height:100vh;display:flex;align-items:center;justify-content:center;background:var(--canvas);padding:24px`}>
      <div style={s`width:520px;max-width:100%;background:var(--surface);border:1px solid var(--border);border-left:3px solid var(--caution-dot);border-radius:14px;box-shadow:var(--shadow-lg);padding:26px 28px`}>
        <div style={s`font-size:11px;letter-spacing:.12em;text-transform:uppercase;color:var(--caution);font-weight:600;margin-bottom:8px`}>
          Setup needed
        </div>
        <div style={s`font-size:19px;font-weight:700;letter-spacing:-.02em;color:var(--ink);margin-bottom:8px`}>
          Supabase isn&apos;t configured yet
        </div>
        <p style={s`font-size:14px;color:var(--ink-2);line-height:1.55;margin-bottom:14px`}>
          Copy <code>.env.example</code> to <code>.env.local</code> and fill in your project
          URL and anon key from Supabase → Project Settings → API, then restart the dev
          server.
        </p>
        <pre style={s`background:var(--surface-2);border:1px solid var(--border);border-radius:9px;padding:12px 14px;font-size:13px;color:var(--ink);overflow-x:auto;line-height:1.6`}>
          {`NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key`}
        </pre>
        <p style={s`font-size:13px;color:var(--ink-2);line-height:1.55;margin-top:14px`}>
          For Google sign-in, also enable the Google provider under Authentication →
          Providers, and add <code>{`<origin>/auth/callback`}</code> to the allowed redirect
          URLs.
        </p>
      </div>
    </div>
  );
}
