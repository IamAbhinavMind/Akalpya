"use client";

import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { TopBar } from "@/components/shell/TopBar";

function PasscodeForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [passcode, setPasscode] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/passcode", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ passcode }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        setError(body?.error?.message ?? "Incorrect passcode.");
        return;
      }
      const next = params.get("next") || "/exams";
      router.replace(next);
    } catch {
      setError("Could not reach the server. Check your connection.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form
      onSubmit={onSubmit}
      className="mx-auto mt-20 flex max-w-sm flex-col gap-4 rounded-sm border border-hairline bg-surface p-6"
    >
      <div>
        <h1 className="font-serif text-[24px] font-medium text-ink">
          Enter exam passcode
        </h1>
        <p className="mt-1 text-[13px] text-ink-muted">
          This workspace protects student scripts and AI grading quota.
        </p>
      </div>
      <label className="flex flex-col gap-1.5">
        <span className="text-[12px] font-medium text-ink-muted">Passcode</span>
        <input
          type="password"
          value={passcode}
          onChange={(e) => setPasscode(e.target.value)}
          required
          autoFocus
          className="h-9 rounded-sm border border-hairline bg-paper px-3 text-[14px] text-ink"
        />
      </label>
      {error ? (
        <p role="alert" className="text-[13px] text-red-pen">
          {error}
        </p>
      ) : null}
      <button
        type="submit"
        disabled={submitting}
        className="h-9 rounded-sm bg-ink px-4 text-[13px] font-medium text-surface transition-colors hover:bg-red-pen disabled:opacity-60"
      >
        {submitting ? "Checking…" : "Unlock workspace"}
      </button>
    </form>
  );
}

export default function PasscodePage() {
  return (
    <div className="min-h-screen bg-paper">
      <TopBar />
      <React.Suspense fallback={null}>
        <PasscodeForm />
      </React.Suspense>
    </div>
  );
}
