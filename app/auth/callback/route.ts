import { NextResponse, type NextRequest } from "next/server";

import {
  DOMAIN_ERROR_PARAM,
  DOMAIN_ERROR_VALUE,
  isAllowedEmail,
} from "@/lib/auth/domain";
import { createClient } from "@/lib/supabase/server";


export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  const next = searchParams.get("next") ?? "/surface";
  const oauthError = searchParams.get("error_description") ?? searchParams.get("error");

  if (oauthError) {
    const url = new URL("/login", origin);
    url.searchParams.set("error", oauthError);
    return NextResponse.redirect(url);
  }

  if (!code) {
    return NextResponse.redirect(new URL("/login", origin));
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);

  if (error) {
    const url = new URL("/login", origin);
    url.searchParams.set("error", error.message);
    return NextResponse.redirect(url);
  }

  const user = data.user;


  if (!isAllowedEmail(user?.email)) {
    await supabase.auth.signOut();
    const url = new URL("/login", origin);
    url.searchParams.set(DOMAIN_ERROR_PARAM, DOMAIN_ERROR_VALUE);
    return NextResponse.redirect(url);
  }

  let destination = next;
  if (next === "/surface" && user?.created_at && user?.last_sign_in_at) {
    const created = new Date(user.created_at).getTime();
    const signedIn = new Date(user.last_sign_in_at).getTime();
    if (Math.abs(signedIn - created) < 5000) destination = "/atlas?welcome=1";
  }

  return NextResponse.redirect(new URL(destination, origin));
}
