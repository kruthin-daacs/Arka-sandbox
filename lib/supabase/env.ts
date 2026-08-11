/**
 * Supabase credentials. Both are public (the anon key is designed to be shipped
 * to the browser); row-level security in your Supabase project is what protects
 * data, not the secrecy of this key.
 *
 * Copy .env.example to .env.local and fill these in.
 */
export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
export const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";

/**
 * The app renders a setup notice instead of a broken auth screen when these are
 * missing, so a fresh clone fails with an explanation rather than a stack trace.
 */
export const isSupabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
