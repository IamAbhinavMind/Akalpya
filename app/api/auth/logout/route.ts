import { NextResponse } from "next/server";
import { DEMO_FACULTY_COOKIE } from "@/lib/auth/session";
import {
  createSupabaseAuthServerClient,
  isSupabaseAuthConfigured,
} from "@/lib/auth/supabase-server";
import { isDemoMode } from "@/lib/config";

export async function POST() {
  if (!isDemoMode() && isSupabaseAuthConfigured()) {
    try {
      const supabase = await createSupabaseAuthServerClient();
      await supabase.auth.signOut();
    } catch {
      // still clear local cookie
    }
  }

  const res = NextResponse.json({ ok: true });
  res.cookies.delete(DEMO_FACULTY_COOKIE);
  return res;
}
