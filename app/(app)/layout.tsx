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


async function loadPayload(): Promise<ContextPayload> {
  if (!contextConfigured()) {
    return offlinePayload(
      "CONTEXT_WORKSPACE_ID is not set — the deployed Intelligence backend has no workspace to read",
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


export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const payload = await loadPayload();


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
