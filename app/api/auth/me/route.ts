import { NextResponse } from "next/server";
import { getCurrentFaculty } from "@/lib/auth/session";
import { isSupabaseAuthConfigured } from "@/lib/auth/supabase-server";
import { isDemoMode } from "@/lib/config";

export async function GET() {
  const faculty = await getCurrentFaculty();
  const authMode = !isDemoMode() && isSupabaseAuthConfigured() ? "supabase" : "demo";
  return NextResponse.json({
    faculty,
    auth_mode: authMode,
    supabase_configured: isSupabaseAuthConfigured(),
  });
}
