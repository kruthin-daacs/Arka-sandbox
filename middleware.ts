import { NextResponse, type NextRequest } from "next/server";
import { createServerClient, type CookieOptions } from "@supabase/ssr";

import {
  DOMAIN_ERROR_PARAM,
  DOMAIN_ERROR_VALUE,
  isAllowedEmail,
} from "@/lib/auth/domain";
import { DEV_AUTH_BYPASS } from "@/lib/auth/devBypass";
import { SUPABASE_ANON_KEY, SUPABASE_URL, isSupabaseConfigured } from "@/lib/supabase/env";

/** Routes reachable without a session. */
const PUBLIC_PATHS = ["/login", "/register", "/auth"];

function isPublic(pathname: string) {
  return PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

/**
 * Runs on every app request to (a) refresh the Supabase session cookie before it
 * expires, (b) enforce the company-domain rule, and (c) gate the authed routes
 * server-side. The prototype's guard was a client-side effect, which meant
 * protected markup shipped to the browser and then redirected; this never sends
 * it at all.
 */
export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  /* Auth off for local development (next dev + NEXT_PUBLIC_DEV_NO_AUTH=1).
     Ahead of every other branch, including the cookie refresh: the point is to
     never touch Supabase at all, so a machine with no project configured still
     gets the whole app. See lib/auth/devBypass.ts for why this cannot ship. */
  if (DEV_AUTH_BYPASS) return NextResponse.next();

  // Without credentials the app shows a setup notice rather than redirect-looping.
  if (!isSupabaseConfigured) return NextResponse.next();

  /*
   * Hands off entirely for /auth/*. Those routes own their own cookie work: the
   * callback has to read the PKCE code verifier and write a fresh session, and
   * sign-out has to clear one. Creating a second Supabase client here — which
   * may rewrite or, on the domain-reject path below, delete `sb-*` cookies —
   * risks interfering with an exchange that is mid-flight.
   */
  if (pathname.startsWith("/auth/")) return NextResponse.next();

  /*
   * Supabase hands us refreshed cookies through setAll at an arbitrary point in
   * the calls below, but we don't know yet whether we'll answer with a pass-
   * through or a redirect. So collect them and stamp them onto whichever
   * response we end up returning — a redirect that drops them would leave the
   * browser holding a stale (or, on sign-out, a still-valid) session.
   */
  const pending: { name: string; value: string; options: CookieOptions }[] = [];

  const supabase = createServerClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        pending.push(...cookiesToSet);
      },
    },
  });

  const finish = (response: NextResponse) => {
    for (const { name, value, options } of pending) {
      response.cookies.set(name, value, options);
    }
    return response;
  };

  // getUser() revalidates against Supabase; getSession() alone trusts the cookie.
  // If Supabase is unreachable we fail closed (treat as signed out) rather than
  // letting the exception 500 every route.
  let user = null;
  try {
    const { data } = await supabase.auth.getUser();
    user = data.user;
  } catch {
    user = null;
  }

  /*
   * Domain gate — before every other branch.
   *
   * Supabase will happily mint a session for any Google account, so a rejection
   * here means someone IS authenticated and must be un-authenticated again. It
   * has to run ahead of the signed-in-user redirect below, or an outside
   * account would ping-pong between /login and /surface forever.
   */
  if (user && !isAllowedEmail(user.email)) {
    try {
      await supabase.auth.signOut();
    } catch {
      // Network failure on sign-out must not strand them in a redirect loop.
    }

    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    url.searchParams.set(DOMAIN_ERROR_PARAM, DOMAIN_ERROR_VALUE);
    const response = finish(NextResponse.redirect(url));

    // Belt and braces: if signOut never reported cookies (it threw, or the SDK
    // changes), clear the session cookies ourselves so the next request is
    // genuinely signed out and /login actually renders.
    for (const c of request.cookies.getAll()) {
      if (c.name.startsWith("sb-")) response.cookies.delete(c.name);
    }
    return response;
  }

  if (!user && !isPublic(pathname)) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    // Send them back where they were headed once signed in.
    url.searchParams.set("next", pathname);
    return finish(NextResponse.redirect(url));
  }

  if (user && (pathname === "/login" || pathname === "/register")) {
    const url = request.nextUrl.clone();
    url.pathname = "/surface";
    url.search = "";
    return finish(NextResponse.redirect(url));
  }

  return finish(NextResponse.next({ request }));
}

export const config = {
  matcher: [
    /*
     * Everything except Next internals and static assets — matching those would
     * run an auth round-trip per image request.
     */
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|woff2?)$).*)",
  ],
};
