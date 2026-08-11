import { RegisterForm } from "@/components/auth/RegisterForm";
import { SetupNotice } from "@/components/auth/SetupNotice";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export const metadata = { title: "Create account — Arka" };

export default function RegisterPage() {
  if (!isSupabaseConfigured) return <SetupNotice />;
  return <RegisterForm />;
}
