import { NextResponse } from "next/server";
import {
  createSupabaseAuthServerClient,
  isSupabaseAuthConfigured,
} from "@/lib/auth/supabase-server";
import { isDemoMode } from "@/lib/config";
import { apiError } from "@/lib/server/http";

export async function POST(request: Request) {
  if (isDemoMode() || !isSupabaseAuthConfigured()) {
    return apiError(
      400,
      "oauth_unavailable_in_demo",
      "Google SSO requires a connected Supabase project with Google OAuth enabled.",
      "Use Demo Professor sign-in or connect Supabase credentials in .env.local.",
    );
  }

  try {
    const origin = new URL(request.url).origin;
    const supabase = await createSupabaseAuthServerClient();
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${origin}/auth/callback?next=/exams`,
      },
    });
    if (error || !data.url) {
      return apiError(
        400,
        "oauth_failed",
        error?.message ?? "Could not start Google sign-in.",
        "Enable the Google provider in your Supabase Auth settings.",
      );
    }
    return NextResponse.json({ url: data.url });
  } catch (err) {
    return apiError(
      500,
      "oauth_error",
      err instanceof Error ? err.message : "OAuth sign-in failed.",
      "Try signing in with your university email and password.",
    );
  }
}
