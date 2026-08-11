import { Suspense } from "react";

import { LoginForm } from "@/components/auth/LoginForm";
import { SetupNotice } from "@/components/auth/SetupNotice";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export const metadata = { title: "Sign in — Arka" };

export default function LoginPage() {
  if (!isSupabaseConfigured) return <SetupNotice />;
  // LoginForm reads ?next= via useSearchParams, which needs a Suspense boundary.
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
