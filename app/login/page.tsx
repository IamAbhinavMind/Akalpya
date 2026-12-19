"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { GraduationCap, SignIn, UserPlus } from "@phosphor-icons/react";
import { useToast } from "@/components/providers";
import {
  FACULTY_ROLE_LABELS,
  type FacultyProfile,
  type FacultyRole,
} from "@/lib/contracts";

interface AuthMeResponse {
  faculty: FacultyProfile | null;
  auth_mode: "supabase" | "demo";
  supabase_configured: boolean;
}

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const queryClient = useQueryClient();
  const toast = useToast();

  const nextUrl = params.get("next") || "/exams";
  const callbackError = params.get("error");

  const [tab, setTab] = React.useState<"signin" | "signup">("signin");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [fullName, setFullName] = React.useState("");
  const [role, setRole] = React.useState<FacultyRole>("professor");
  const [department, setDepartment] = React.useState("Computer Science & Engineering");
  const [institution, setInstitution] = React.useState("GEC Gopalganj");
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(
    callbackError ? "Sign-in callback failed. Please try again." : null,
  );
  const [confirmationSent, setConfirmationSent] = React.useState(false);

  const { data: authMeta } = useQuery<AuthMeResponse>({
    queryKey: ["auth-me"],
    queryFn: async () => {
      const res = await fetch("/api/auth/me");
      return res.json();
    },
  });

  async function handleSignIn(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setError(body?.error?.message ?? "Could not sign in.");
        return;
      }
      await queryClient.invalidateQueries({ queryKey: ["auth-me"] });
      toast.push(`Signed in as ${body.faculty.full_name}.`, "success");
      router.replace(nextUrl);
    } catch {
      setError("Network error while signing in. Check your connection.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSignUp(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setConfirmationSent(false);
    try {
      const res = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          password,
          full_name: fullName,
          role,
          department,
          institution,
        }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setError(body?.error?.message ?? "Could not create faculty account.");
        return;
      }
      if (body.needs_email_confirmation) {
        setConfirmationSent(true);
        return;
      }
      await queryClient.invalidateQueries({ queryKey: ["auth-me"] });
      toast.push(`Welcome, ${body.faculty.full_name}.`, "success");
      router.replace(nextUrl);
    } catch {
      setError("Network error during registration. Check your connection.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDemoSignIn() {
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ demo: true }),
      });
      if (!res.ok) {
        setError("Could not start demo faculty session.");
        return;
      }
      await queryClient.invalidateQueries({ queryKey: ["auth-me"] });
      toast.push("Signed in as Dr. Meera Nair (Demo Professor).", "success");
      router.replace(nextUrl);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleGoogleOAuth() {
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/oauth", { method: "POST" });
      const body = await res.json().catch(() => null);
      if (!res.ok || !body?.url) {
        setError(body?.error?.message ?? "Google SSO is not enabled yet.");
        return;
      }
      window.location.href = body.url;
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto grid max-w-[980px] grid-cols-1 gap-8 px-6 py-12 md:grid-cols-12 md:items-start">
      {/* Left editorial context column */}
      <section className="md:col-span-5 md:pt-4">
        <div className="flex items-baseline gap-2.5">
          <Link href="/exams" className="font-serif text-[34px] font-semibold tracking-tight text-ink">
            Parakh
          </Link>
          <span className="font-serif text-[26px] text-red-pen">परख</span>
        </div>
        <h1 className="mt-3 font-serif text-[22px] font-normal leading-snug text-ink">
          Faculty evaluation workspace for handwritten university scripts.
        </h1>
        <p className="mt-3 text-[14px] leading-relaxed text-ink-muted">
          Sign in with your university email to manage exams, grade scripts against rubrics, and ripple consistent marking decisions across an entire class with{" "}
          <strong className="font-medium text-ink">Rubric Ripple</strong>.
        </p>

        <div className="mt-6 flex flex-col gap-2.5 border-t border-hairline pt-5 text-[13px] text-ink-muted">
          <div className="flex items-start gap-2">
            <GraduationCap size={16} className="mt-0.5 shrink-0 text-red-pen" />
            <span>
              Backed by <strong className="text-ink">Supabase Auth</strong> &amp; row-level faculty isolation for professors, lecturers, HODs, and TAs.
            </span>
          </div>
          <p className="font-mono text-[11px] uppercase tracking-wide text-ink-muted">
            Auth mode:{" "}
            <span className={authMeta?.auth_mode === "supabase" ? "text-approved" : "text-red-pen"}>
              {authMeta?.auth_mode === "supabase"
                ? "Supabase Auth connected"
                : "Demo faculty session (ready for Supabase keys)"}
            </span>
          </p>
        </div>
      </section>

      {/* Right auth card */}
      <section className="rounded-sm border border-hairline bg-surface p-6 md:col-span-7">
        {/* Tabs */}
        <div className="mb-5 flex border-b border-hairline">
          <button
            type="button"
            onClick={() => {
              setTab("signin");
              setError(null);
            }}
            className={`relative mr-6 pb-2.5 text-[13px] font-medium transition-colors ${
              tab === "signin" ? "text-ink" : "text-ink-muted hover:text-ink"
            }`}
          >
            Faculty sign in
            {tab === "signin" ? (
              <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-red-pen" />
            ) : null}
          </button>
          <button
            type="button"
            onClick={() => {
              setTab("signup");
              setError(null);
            }}
            className={`relative pb-2.5 text-[13px] font-medium transition-colors ${
              tab === "signup" ? "text-ink" : "text-ink-muted hover:text-ink"
            }`}
          >
            Register faculty account
            {tab === "signup" ? (
              <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-red-pen" />
            ) : null}
          </button>
        </div>

        {confirmationSent ? (
          <div className="rounded-sm border border-approved/40 bg-paper p-4 text-[13px]">
            <p className="font-semibold text-approved">Check your university inbox</p>
            <p className="mt-1 text-ink-muted">
              We sent a Supabase verification link to <strong>{email}</strong>. Click it to activate your faculty profile and sign in.
            </p>
          </div>
        ) : tab === "signin" ? (
          <form onSubmit={handleSignIn} className="flex flex-col gap-4">
            <label className="flex flex-col gap-1.5">
              <span className="text-[12px] font-medium text-ink-muted">University email</span>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="professor@university.ac.in"
                className="h-9 rounded-sm border border-hairline bg-paper px-3 text-[14px] text-ink"
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-[12px] font-medium text-ink-muted">Password</span>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 6 characters"
                className="h-9 rounded-sm border border-hairline bg-paper px-3 text-[14px] text-ink"
              />
            </label>

            {error ? (
              <p role="alert" className="rounded-[2px] border border-red-pen/30 bg-warn px-3 py-2 text-[13px] text-red-pen">
                {error}
              </p>
            ) : null}

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex h-9 items-center justify-center gap-2 rounded-sm bg-ink px-4 text-[13px] font-medium text-surface transition-colors hover:bg-red-pen disabled:opacity-50"
            >
              <SignIn size={15} />
              {submitting ? "Signing in…" : "Sign in"}
            </button>
          </form>
        ) : (
          <form onSubmit={handleSignUp} className="flex flex-col gap-3.5">
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <label className="flex flex-col gap-1">
                <span className="text-[12px] font-medium text-ink-muted">Full name</span>
                <input
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Dr. Rajesh Verma"
                  className="h-9 rounded-sm border border-hairline bg-paper px-3 text-[14px] text-ink"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-[12px] font-medium text-ink-muted">Role</span>
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value as FacultyRole)}
                  className="h-9 rounded-sm border border-hairline bg-paper px-3 text-[14px] text-ink"
                >
                  {(Object.keys(FACULTY_ROLE_LABELS) as FacultyRole[]).map((r) => (
                    <option key={r} value={r}>
                      {FACULTY_ROLE_LABELS[r]}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <label className="flex flex-col gap-1">
                <span className="text-[12px] font-medium text-ink-muted">Department</span>
                <input
                  required
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  placeholder="Computer Science"
                  className="h-9 rounded-sm border border-hairline bg-paper px-3 text-[14px] text-ink"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-[12px] font-medium text-ink-muted">University / College</span>
                <input
                  required
                  value={institution}
                  onChange={(e) => setInstitution(e.target.value)}
                  placeholder="GEC Gopalganj"
                  className="h-9 rounded-sm border border-hairline bg-paper px-3 text-[14px] text-ink"
                />
              </label>
            </div>

            <label className="flex flex-col gap-1">
              <span className="text-[12px] font-medium text-ink-muted">University email</span>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="faculty@gecgopalganj.ac.in"
                className="h-9 rounded-sm border border-hairline bg-paper px-3 text-[14px] text-ink"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-[12px] font-medium text-ink-muted">Password</span>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 6 characters"
                className="h-9 rounded-sm border border-hairline bg-paper px-3 text-[14px] text-ink"
              />
            </label>

            {error ? (
              <p role="alert" className="rounded-[2px] border border-red-pen/30 bg-warn px-3 py-2 text-[13px] text-red-pen">
                {error}
              </p>
            ) : null}

            <button
              type="submit"
              disabled={submitting}
              className="mt-1 inline-flex h-9 items-center justify-center gap-2 rounded-sm bg-ink px-4 text-[13px] font-medium text-surface transition-colors hover:bg-red-pen disabled:opacity-50"
            >
              <UserPlus size={15} />
              {submitting ? "Creating account…" : "Create faculty account"}
            </button>
          </form>
        )}

        {/* Secondary options */}
        <div className="mt-5 flex flex-col gap-2.5 border-t border-hairline pt-4">
          <button
            type="button"
            onClick={handleGoogleOAuth}
            disabled={submitting}
            className="h-9 rounded-sm border border-hairline bg-paper px-4 text-[13px] font-medium text-ink transition-colors hover:border-ink disabled:opacity-50"
          >
            Continue with Google (University SSO)
          </button>

          {authMeta?.auth_mode !== "supabase" ? (
            <button
              type="button"
              onClick={handleDemoSignIn}
              disabled={submitting}
              className="h-9 rounded-sm border border-red-pen/40 bg-warn px-4 text-[13px] font-medium text-red-pen transition-colors hover:bg-red-pen hover:text-surface disabled:opacity-50"
            >
              Continue as Demo Professor (Dr. Meera Nair)
            </button>
          ) : null}
        </div>
      </section>
    </div>
  );
}

export default function LoginPage() {
  return (
    <main className="min-h-screen bg-paper">
      <React.Suspense fallback={null}>
        <LoginForm />
      </React.Suspense>
    </main>
  );
}
