import { NextResponse, type NextRequest } from "next/server";
import { createServerClient, type CookieOptions } from "@supabase/ssr";

import {
  DOMAIN_ERROR_PARAM,
  DOMAIN_ERROR_VALUE,
  isAllowedEmail,
} from "@/lib/auth/domain";
import { DEV_AUTH_BYPASS } from "@/lib/auth/devBypass";
import { SUPABASE_ANON_KEY, SUPABASE_URL, isSupabaseConfigured } from "@/lib/supabase/env";

const PUBLIC_PATHS = ["/login", "/register", "/auth"];

function isPublic(pathname: string) {
  return PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}


export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;


  if (DEV_AUTH_BYPASS) return NextResponse.next();

  // Without credentials the app shows a setup notice rather than redirect-looping.
  if (!isSupabaseConfigured) return NextResponse.next();


  if (pathname.startsWith("/auth/")) return NextResponse.next();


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

  let user = null;
  try {
    const { data } = await supabase.auth.getUser();
    user = data.user;
  } catch {
    user = null;
  }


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

    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|woff2?)$).*)",
  ],
};
