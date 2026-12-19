import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

const PASSCODE_COOKIE = "parakh_passcode";

/**
 * Auth middleware supporting:
 * 1. Real Supabase Auth (@supabase/ssr) cookie session refresh + redirect to /login
 * 2. Optional shared APP_PASSCODE guard when Supabase Auth is not active
 * 3. Frictionless DEMO_MODE=1 where both direct demo access and /login work
 */
export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (
    pathname === "/" ||
    pathname === "/demo" ||
    pathname.startsWith("/demo/") ||
    pathname.startsWith("/api/demo/") ||
    pathname.startsWith("/_next") ||
    pathname.startsWith("/api/auth/") ||
    pathname === "/login" ||
    pathname === "/auth/callback" ||
    pathname === "/passcode" ||
    pathname === "/api/passcode" ||
    pathname === "/favicon.ico"
  ) {
    return NextResponse.next();
  }

  const demoMode = process.env.DEMO_MODE === "1";
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  // Live Supabase Auth session guard
  if (!demoMode && supabaseUrl && supabaseAnonKey) {
    let response = NextResponse.next({ request });

    const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          for (const { name, value } of cookiesToSet) {
            request.cookies.set(name, value);
          }
          response = NextResponse.next({ request });
          for (const { name, value, options } of cookiesToSet) {
            response.cookies.set(name, value, options);
          }
        },
      },
    });

    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      if (pathname.startsWith("/api/")) {
        return NextResponse.json(
          {
            error: {
              code: "unauthorized",
              message: "University faculty sign-in required.",
              hint: "Sign in at /login with your faculty account.",
            },
          },
          { status: 401 },
        );
      }
      const loginUrl = request.nextUrl.clone();
      loginUrl.pathname = "/login";
      loginUrl.searchParams.set("next", pathname);
      return NextResponse.redirect(loginUrl);
    }

    return response;
  }

  // Fallback legacy shared passcode guard
  const requiredPasscode = process.env.APP_PASSCODE;
  if (!requiredPasscode || demoMode) {
    return NextResponse.next();
  }

  if (request.cookies.get(PASSCODE_COOKIE)?.value === requiredPasscode) {
    return NextResponse.next();
  }

  if (pathname.startsWith("/api/")) {
    return NextResponse.json(
      {
        error: {
          code: "unauthorized",
          message: "Passcode required to access this workspace.",
          hint: "Enter the shared passcode on the login page.",
        },
      },
      { status: 401 },
    );
  }

  const url = request.nextUrl.clone();
  url.pathname = "/passcode";
  url.searchParams.set("next", pathname);
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
