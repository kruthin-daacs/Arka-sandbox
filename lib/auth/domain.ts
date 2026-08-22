
const RAW = process.env.NEXT_PUBLIC_ALLOWED_EMAIL_DOMAINS ?? "dataactions.ai";

export const ALLOWED_EMAIL_DOMAINS = RAW.split(",")
  .map((d) => d.trim().toLowerCase().replace(/^@/, ""))
  .filter(Boolean);


export function isAllowedEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  const at = email.lastIndexOf("@");
  if (at < 1) return false;
  const domain = email.slice(at + 1).trim().toLowerCase();
  return ALLOWED_EMAIL_DOMAINS.includes(domain);
}

export const DOMAIN_LABEL = ALLOWED_EMAIL_DOMAINS.map((d) => `@${d}`).join(" or ");

export const DOMAIN_MESSAGE = `Arka is limited to ${DOMAIN_LABEL} accounts. Sign in with your work email.`;


export const GOOGLE_HOSTED_DOMAIN =
  ALLOWED_EMAIL_DOMAINS.length === 1 ? ALLOWED_EMAIL_DOMAINS[0] : undefined;

export const DOMAIN_ERROR_PARAM = "error";
export const DOMAIN_ERROR_VALUE = "domain";
