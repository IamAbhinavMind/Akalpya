"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import * as Popover from "@radix-ui/react-popover";
import { CaretDown, SignOut, UserCircle } from "@phosphor-icons/react";
import { FACULTY_ROLE_LABELS, type FacultyProfile } from "@/lib/contracts";

interface AuthMeResponse {
  faculty: FacultyProfile | null;
  auth_mode: "supabase" | "demo";
}

function FacultyAccountControl() {
  const router = useRouter();
  const queryClient = useQueryClient();

  const { data } = useQuery<AuthMeResponse>({
    queryKey: ["auth-me"],
    queryFn: async () => {
      const res = await fetch("/api/auth/me");
      if (!res.ok) return { faculty: null, auth_mode: "demo" };
      return res.json();
    },
    staleTime: 60_000,
  });

  async function handleSignOut() {
    await fetch("/api/auth/logout", { method: "POST" });
    await queryClient.invalidateQueries({ queryKey: ["auth-me"] });
    router.push("/login");
  }

  if (!data?.faculty) {
    return (
      <Link
        href="/login"
        className="inline-flex h-7 items-center gap-1.5 rounded-[2px] border border-hairline bg-paper px-2.5 text-[12px] font-medium text-ink hover:border-red-pen hover:text-red-pen"
      >
        <UserCircle size={14} /> Faculty sign in
      </Link>
    );
  }

  const faculty = data.faculty;
  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <button
          type="button"
          className="inline-flex h-8 items-center gap-2 rounded-[2px] border border-hairline bg-paper px-2.5 text-[12px] text-ink hover:border-ink"
        >
          <UserCircle size={15} className="text-red-pen" />
          <span className="max-w-[160px] truncate font-medium">{faculty.full_name}</span>
          <span className="hidden text-ink-muted sm:inline">
            · {FACULTY_ROLE_LABELS[faculty.role]}
          </span>
          <CaretDown size={12} className="text-ink-muted" />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="end"
          sideOffset={6}
          className="z-50 w-64 rounded-sm border border-hairline bg-surface p-3 shadow-dialog"
        >
          <p className="text-[13px] font-semibold text-ink">{faculty.full_name}</p>
          <p className="text-[12px] text-ink-muted">{faculty.email}</p>
          <div className="mt-2 border-t border-hairline pt-2 text-[12px] text-ink-muted">
            <p className="text-ink">{FACULTY_ROLE_LABELS[faculty.role]}</p>
            <p>{faculty.department}</p>
            <p>{faculty.institution}</p>
          </div>
          <div className="mt-3 flex items-center justify-between border-t border-hairline pt-2.5">
            <span className="font-mono text-[10px] uppercase tracking-wide text-ink-muted">
              {faculty.auth_provider === "supabase" ? "Supabase Auth" : "Demo session"}
            </span>
            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex items-center gap-1 text-[12px] font-medium text-red-pen hover:underline"
            >
              <SignOut size={13} /> Sign out
            </button>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

export function TopBar({
  examTitle,
  mode,
}: {
  examTitle?: string;
  mode?: "memory" | "supabase";
}) {
  return (
    <header className="no-print border-b border-hairline bg-surface">
      <div className="mx-auto flex h-12 max-w-[1440px] items-center justify-between px-6">
        <div className="flex min-w-0 items-center gap-4">
          <Link
            href="/exams"
            className="flex shrink-0 items-baseline gap-2 text-ink no-underline"
          >
            <span className="font-serif text-[21px] font-semibold tracking-tight">
              Parakh
            </span>
            <span className="font-serif text-[16px] text-red-pen">परख</span>
          </Link>
          {examTitle ? (
            <>
              <span className="text-hairline" aria-hidden="true">
                /
              </span>
              <span className="truncate text-[14px] font-medium text-ink">
                {examTitle}
              </span>
            </>
          ) : null}
        </div>
        <div className="flex shrink-0 items-center gap-3">
          {mode === "memory" ? (
            <span className="hidden rounded-[2px] border border-hairline bg-paper px-2 py-0.5 font-mono text-[11px] uppercase tracking-wide text-ink-muted md:inline">
              Demo fixtures
            </span>
          ) : null}
          <Link
            href="/exams"
            className="text-[13px] text-ink-muted transition-colors hover:text-ink"
          >
            All exams
          </Link>
          <FacultyAccountControl />
        </div>
      </div>
    </header>
  );
}

export function ExamTabs({ examId }: { examId: string }) {
  const pathname = usePathname();
  const tabs = [
    { href: `/exams/${examId}/sheets`, label: "Sheets" },
    { href: `/exams/${examId}/review`, label: "Review" },
    { href: `/exams/${examId}/insights`, label: "Insights" },
    { href: `/exams/${examId}/reports`, label: "Reports" },
  ];

  return (
    <nav
      aria-label="Exam sections"
      className="no-print border-b border-hairline bg-paper"
    >
      <div className="mx-auto flex h-10 max-w-[1440px] items-center gap-6 px-6">
        {tabs.map((tab) => {
          const active = pathname.startsWith(tab.href);
          return (
            <Link
              key={tab.href}
              href={tab.href}
              className={`relative flex h-full items-center text-[13px] font-medium transition-colors ${
                active ? "text-ink" : "text-ink-muted hover:text-ink"
              }`}
            >
              {tab.label}
              {active ? (
                <span
                  aria-hidden="true"
                  className="absolute bottom-0 left-0 right-0 h-[2px] bg-red-pen"
                />
              ) : null}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
