import { NextResponse } from "next/server";
import {
  DEMO_FACULTY_COOKIE,
  encodeDemoFacultyCookie,
} from "@/lib/auth/session";
import {
  createSupabaseAuthServerClient,
  isSupabaseAuthConfigured,
} from "@/lib/auth/supabase-server";
import { isDemoMode } from "@/lib/config";
import { SignUpRequestSchema } from "@/lib/contracts";
import { apiError, parseBody } from "@/lib/server/http";

export async function POST(request: Request) {
  const { data, error } = await parseBody(request, SignUpRequestSchema);
  if (error) return error;

  if (!isDemoMode() && isSupabaseAuthConfigured()) {
    try {
      const origin = new URL(request.url).origin;
      const supabase = await createSupabaseAuthServerClient();
      const { data: authData, error: authErr } = await supabase.auth.signUp({
        email: data.email,
        password: data.password,
        options: {
          emailRedirectTo: `${origin}/auth/callback`,
          data: {
            full_name: data.full_name.trim(),
            role: data.role,
            department: data.department.trim(),
            institution: data.institution.trim(),
          },
        },
      });

      if (authErr || !authData.user) {
        return apiError(
          400,
          "signup_failed",
          authErr?.message ?? "Could not create faculty account.",
          "Check your email format or try signing in if you already have an account.",
        );
      }

      const needsConfirmation = !authData.session;
      return NextResponse.json({
        mode: "supabase",
        needs_email_confirmation: needsConfirmation,
        faculty: {
          id: authData.user.id,
          email: authData.user.email ?? data.email,
          full_name: data.full_name.trim(),
          role: data.role,
          department: data.department.trim(),
          institution: data.institution.trim(),
          auth_provider: "supabase",
        },
      });
    } catch (err) {
      return apiError(
        500,
        "signup_error",
        err instanceof Error ? err.message : "Could not register account.",
        "Verify your Supabase Auth configuration and retry.",
      );
    }
  }

  // Demo mode registration stores the faculty profile directly in an HttpOnly cookie
  const demoFaculty = {
    id: `fac-${Buffer.from(data.email).toString("hex").slice(0, 8)}`,
    email: data.email,
    full_name: data.full_name.trim(),
    role: data.role,
    department: data.department.trim(),
    institution: data.institution.trim(),
    auth_provider: "demo" as const,
  };

  const res = NextResponse.json({
    mode: "demo",
    needs_email_confirmation: false,
    faculty: demoFaculty,
  });
  res.cookies.set(DEMO_FACULTY_COOKIE, encodeDemoFacultyCookie(demoFaculty), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
  return res;
}
