/**
 * Local-only escape hatch: run the app with auth switched off.
 *
 * Set NEXT_PUBLIC_DEV_NO_AUTH=1 in .env.local and every authed route renders
 * against a stub session — no Supabase project, no sign-in, no redirect to
 * whatever Site URL the Supabase dashboard happens to point at. Useful for
 * working on Atlas, the surfaces and the threads, which is most of the app.
 *
 * Two things keep this from ever being a production hole:
 *
 * 1. It is ALSO gated on NODE_ENV, which Next sets to "production" for both
 *    `next build` and `next start`. So the flag leaking into a deployed
 *    environment — or into a local production build — changes nothing; only
 *    `next dev` honours it.
 * 2. It is read in exactly one place per layer (middleware, the authed layout,
 *    the chrome), so there is no second copy of the rule to fall out of step.
 *
 * The domain rule in ./domain.ts is untouched: bypassing auth skips the check
 * rather than widening it.
 */
export const DEV_AUTH_BYPASS =
  process.env.NODE_ENV !== "production" && process.env.NEXT_PUBLIC_DEV_NO_AUTH === "1";

/** The stub the chrome renders instead of a real session. */
export const DEV_USER = {
  name: "Local Dev",
  email: "dev@localhost",
  avatarUrl: null,
};
