/**
 * Who is allowed in.
 *
 * Sign-in is limited to a company email domain. This module is the single
 * source of truth for that rule — it is imported by the middleware (the real
 * gate), the app layout (backstop), the OAuth callback, and both forms (which
 * only make the rule visible early; they enforce nothing on their own, since a
 * determined caller can talk to Supabase directly).
 *
 * Override with NEXT_PUBLIC_ALLOWED_EMAIL_DOMAINS (comma-separated) to add a
 * second domain or to widen it for a local environment.
 */
const RAW = process.env.NEXT_PUBLIC_ALLOWED_EMAIL_DOMAINS ?? "dataactions.ai";

export const ALLOWED_EMAIL_DOMAINS = RAW.split(",")
  .map((d) => d.trim().toLowerCase().replace(/^@/, ""))
  .filter(Boolean);

/** Exact domain match — `evil-dataactions.ai` and `dataactions.ai.evil.com` both fail. */
export function isAllowedEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  const at = email.lastIndexOf("@");
  if (at < 1) return false;
  const domain = email.slice(at + 1).trim().toLowerCase();
  return ALLOWED_EMAIL_DOMAINS.includes(domain);
}

/** "@dataactions.ai" — or "@a.com or @b.com" if more than one is configured. */
export const DOMAIN_LABEL = ALLOWED_EMAIL_DOMAINS.map((d) => `@${d}`).join(" or ");

/** Shown on both forms and after a rejected Google sign-in. */
export const DOMAIN_MESSAGE = `Arka is limited to ${DOMAIN_LABEL} accounts. Sign in with your work email.`;

/**
 * Google's hosted-domain hint. It pre-filters the account chooser so people
 * don't pick a personal account and get bounced — a convenience, not a control
 * (it is a query param the user can strip), which is why the server still checks.
 */
export const GOOGLE_HOSTED_DOMAIN =
  ALLOWED_EMAIL_DOMAINS.length === 1 ? ALLOWED_EMAIL_DOMAINS[0] : undefined;

/** Query flag the middleware and callback use to explain the bounce on /login. */
export const DOMAIN_ERROR_PARAM = "error";
export const DOMAIN_ERROR_VALUE = "domain";
