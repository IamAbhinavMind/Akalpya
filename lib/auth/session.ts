import { cookies } from "next/headers";
import {
  FacultyProfileSchema,
  type FacultyProfile,
  type FacultyRole,
} from "@/lib/contracts";
import { isDemoMode } from "@/lib/config";
import {
  createSupabaseAuthServerClient,
  isSupabaseAuthConfigured,
} from "./supabase-server";

export const DEMO_FACULTY_COOKIE = "parakh_faculty_demo";

export const DEFAULT_DEMO_FACULTY: FacultyProfile = {
  id: "fac-demo-meera",
  email: "meera.nair@gecgopalganj.ac.in",
  full_name: "Dr. Meera Nair",
  role: "professor",
  department: "Life Sciences & Biotechnology",
  institution: "GEC Gopalganj",
  auth_provider: "demo",
};

export function encodeDemoFacultyCookie(profile: FacultyProfile): string {
  return Buffer.from(JSON.stringify(profile), "utf8").toString("base64url");
}

export function decodeDemoFacultyCookie(raw: string | undefined): FacultyProfile | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(Buffer.from(raw, "base64url").toString("utf8"));
    const checked = FacultyProfileSchema.safeParse(parsed);
    return checked.success ? checked.data : null;
  } catch {
    return null;
  }
}

/**
 * Resolves the currently signed-in university faculty member.
 * - Live mode: reads Supabase Auth session via @supabase/ssr and hydrates faculty_profiles.
 * - Demo mode: reads the signed-in demo faculty cookie (or returns null if signed out).
 */
export async function getCurrentFaculty(): Promise<FacultyProfile | null> {
  if (!isDemoMode() && isSupabaseAuthConfigured()) {
    try {
      const supabase = await createSupabaseAuthServerClient();
      const {
        data: { user },
        error,
      } = await supabase.auth.getUser();
      if (error || !user) return null;

      const { data: profileRow } = await supabase
        .from("faculty_profiles")
        .select("*")
        .eq("id", user.id)
        .maybeSingle();

      const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
      const rawRole = String(profileRow?.role ?? meta.role ?? "professor");
      const role: FacultyRole =
        rawRole === "hod" ||
        rawRole === "professor" ||
        rawRole === "assistant_professor" ||
        rawRole === "lecturer" ||
        rawRole === "teaching_assistant"
          ? rawRole
          : "professor";

      return {
        id: user.id,
        email: String(profileRow?.email ?? user.email ?? ""),
        full_name: String(
          profileRow?.full_name ??
            meta.full_name ??
            (user.email ? user.email.split("@")[0] : "Faculty Member"),
        ),
        role,
        department: String(
          profileRow?.department ?? meta.department ?? "General Studies",
        ),
        institution: String(
          profileRow?.institution ?? meta.institution ?? "University",
        ),
        auth_provider: "supabase",
      };
    } catch {
      return null;
    }
  }

  // Demo mode cookie lookup
  const cookieStore = await cookies();
  return decodeDemoFacultyCookie(cookieStore.get(DEMO_FACULTY_COOKIE)?.value);
}
