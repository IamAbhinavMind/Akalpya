import { NextResponse } from "next/server";
import { z } from "zod";
import {
  DEFAULT_DEMO_FACULTY,
  DEMO_FACULTY_COOKIE,
  encodeDemoFacultyCookie,
} from "@/lib/auth/session";
import {
  createSupabaseAuthServerClient,
  isSupabaseAuthConfigured,
} from "@/lib/auth/supabase-server";
import { isDemoMode } from "@/lib/config";
import { SignInRequestSchema } from "@/lib/contracts";
import { apiError, parseBody } from "@/lib/server/http";

const SessionBodySchema = z.union([
  z.object({ demo: z.literal(true) }),
  SignInRequestSchema,
]);

export async function POST(request: Request) {
  const { data, error } = await parseBody(request, SessionBodySchema);
  if (error) return error;

  // Instant Demo Professor sign-in (only available when DEMO_MODE or Supabase Auth isn't configured)
  if ("demo" in data) {
    const res = NextResponse.json({ faculty: DEFAULT_DEMO_FACULTY, mode: "demo" });
    res.cookies.set(
      DEMO_FACULTY_COOKIE,
      encodeDemoFacultyCookie(DEFAULT_DEMO_FACULTY),
      {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/",
        maxAge: 60 * 60 * 24 * 7,
      },
    );
    return res;
  }

  // Real Supabase Auth sign-in when configured
  if (!isDemoMode() && isSupabaseAuthConfigured()) {
    try {
      const supabase = await createSupabaseAuthServerClient();
      const { data: authData, error: authErr } =
        await supabase.auth.signInWithPassword({
          email: data.email,
          password: data.password,
        });

      if (authErr || !authData.user) {
        return apiError(
          401,
          "invalid_credentials",
          authErr?.message ?? "Invalid university email or password.",
          "Verify your credentials or register a new faculty account.",
        );
      }

      const { data: profileRow } = await supabase
        .from("faculty_profiles")
        .select("*")
        .eq("id", authData.user.id)
        .maybeSingle();

      const meta = (authData.user.user_metadata ?? {}) as Record<string, unknown>;
      return NextResponse.json({
        mode: "supabase",
        faculty: {
          id: authData.user.id,
          email: String(profileRow?.email ?? authData.user.email ?? data.email),
          full_name: String(
            profileRow?.full_name ?? meta.full_name ?? data.email.split("@")[0],
          ),
          role: String(profileRow?.role ?? meta.role ?? "professor"),
          department: String(
            profileRow?.department ?? meta.department ?? "General Studies",
          ),
          institution: String(
            profileRow?.institution ?? meta.institution ?? "University",
          ),
          auth_provider: "supabase",
        },
      });
    } catch (err) {
      return apiError(
        500,
        "auth_error",
        err instanceof Error ? err.message : "Could not sign in with Supabase.",
        "Check your Supabase environment variables and retry.",
      );
    }
  }

  // Demo fallback for email/password sign-in when Supabase isn't wired yet
  const inferredName = data.email
    .split("@")[0]
    ?.replace(/[._-]+/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase()) || "Faculty Member";
  const demoFaculty = {
    ...DEFAULT_DEMO_FACULTY,
    id: `fac-${Buffer.from(data.email).toString("hex").slice(0, 8)}`,
    email: data.email,
    full_name: inferredName.startsWith("Dr") ? inferredName : `Prof. ${inferredName}`,
  };

  const res = NextResponse.json({ faculty: demoFaculty, mode: "demo" });
  res.cookies.set(DEMO_FACULTY_COOKIE, encodeDemoFacultyCookie(demoFaculty), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
  return res;
}
