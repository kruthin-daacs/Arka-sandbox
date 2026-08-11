import { redirect } from "next/navigation";

import { AppShell, type SessionUser } from "@/components/AppShell";
import {
  DOMAIN_ERROR_PARAM,
  DOMAIN_ERROR_VALUE,
  isAllowedEmail,
} from "@/lib/auth/domain";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";

/**
 * Everything behind sign-in shares the chrome. Middleware already gates these
 * routes; this second check is what makes `user` non-null for the tree below,
 * and covers the case where middleware is bypassed.
 */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  if (!isSupabaseConfigured) redirect("/login");

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  /* Same rule as the middleware, repeated because this is the layer that
     actually renders company data. A Server Component can't clear the session
     cookie, so we bounce to /login and let the middleware sign them out there. */
  if (!isAllowedEmail(user.email)) {
    redirect(`/login?${DOMAIN_ERROR_PARAM}=${DOMAIN_ERROR_VALUE}`);
  }

  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  const name =
    (typeof meta.full_name === "string" && meta.full_name) ||
    (typeof meta.name === "string" && meta.name) ||
    (user.email ? user.email.split("@")[0] : "Account");

  const sessionUser: SessionUser = {
    name,
    email: user.email ?? "",
    avatarUrl: typeof meta.avatar_url === "string" ? meta.avatar_url : null,
  };

  return <AppShell user={sessionUser}>{children}</AppShell>;
}
