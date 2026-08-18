import { redirect } from "next/navigation";

import { AppShell, type SessionUser } from "@/components/AppShell";
import {
  DOMAIN_ERROR_PARAM,
  DOMAIN_ERROR_VALUE,
  isAllowedEmail,
} from "@/lib/auth/domain";
import { DEV_AUTH_BYPASS, DEV_USER } from "@/lib/auth/devBypass";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { AppProvider } from "@/lib/store";
import { contextConfigured } from "@/lib/context/client";
import { composeContext, offlinePayload } from "@/lib/context/compose";
import type { ContextPayload } from "@/lib/context/compose";

/**
 * Read the intelligence layer once per request, for the whole authed tree.
 *
 * Here rather than per screen because every screen reads the same two context
 * graphs, and a fetch per screen would re-ask for the same graphs on every
 * navigation. This is also the only layer that can hand the result to both the
 * server render and the client, which is what keeps hydration consistent.
 *
 * It cannot throw: `composeContext` returns a payload with `miss` reasons
 * rather than rejecting, so a dead service costs the app its live figures and
 * nothing else. The try/catch is a backstop for the genuinely unexpected —
 * a layout that throws takes down every authed route.
 */
async function loadPayload(): Promise<ContextPayload> {
  if (!contextConfigured()) {
    return offlinePayload(
      "CONTEXT_MCP_URL / CONTEXT_WORKSPACE_ID are not set — nothing can be read",
    );
  }
  try {
    return await composeContext();
  } catch (error) {
    return offlinePayload(
      `the intelligence layer could not be read — ${(error as Error).message}`,
    );
  }
}

/**
 * Everything behind sign-in shares the chrome. Middleware already gates these
 * routes; this second check is what makes `user` non-null for the tree below,
 * and covers the case where middleware is bypassed.
 */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const payload = await loadPayload();

  /* Auth off for local development — render the app against a stub session
     rather than a Supabase one. Middleware has already waved the request
     through, so this is the only other layer that needs to know. */
  if (DEV_AUTH_BYPASS) {
    return (
      <AppProvider payload={payload}>
        <AppShell user={DEV_USER}>{children}</AppShell>
      </AppProvider>
    );
  }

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

  return (
    <AppProvider payload={payload}>
      <AppShell user={sessionUser}>{children}</AppShell>
    </AppProvider>
  );
}
