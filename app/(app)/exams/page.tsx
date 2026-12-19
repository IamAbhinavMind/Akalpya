"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Plus, WarningCircle } from "@phosphor-icons/react";
import { TopBar } from "@/components/shell/TopBar";
import { EmptyState, ErrorBanner, Skeleton } from "@/components/ui/primitives";
import type { ExamListItem } from "@/lib/contracts";

interface ExamsResponse {
  exams: ExamListItem[];
  mode: "memory" | "supabase";
}

export default function ExamsPage() {
  const { data, isLoading, error, refetch } = useQuery<ExamsResponse>({
    queryKey: ["exams"],
    queryFn: async () => {
      const res = await fetch("/api/exams");
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error?.message ?? "Could not load exams.");
      }
      return res.json();
    },
  });

  return (
    <div className="min-h-screen bg-paper">
      <TopBar mode={data?.mode} />
      <main className="mx-auto max-w-[1200px] px-6 py-8">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4 border-b border-hairline pb-4">
          <div>
            <h1 className="font-serif text-[28px] font-medium leading-tight text-ink">
              Exams
            </h1>
            <p className="mt-1 text-[14px] text-ink-muted">
              Create an exam with model answers and rubrics, upload scripts, and review every mark before finalizing.
            </p>
          </div>
          <Link
            href="/exams/new"
            className="inline-flex h-9 items-center gap-2 rounded-sm bg-ink px-4 text-[13px] font-medium text-surface transition-colors hover:bg-red-pen"
          >
            <Plus size={15} weight="bold" />
            New exam
          </Link>
        </div>

        {isLoading ? (
          <div className="flex flex-col gap-2">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        ) : error ? (
          <ErrorBanner
            title="Could not load exams"
            message={error.message}
            hint="Check your connection or database configuration and retry."
            onRetry={() => refetch()}
          />
        ) : !data || data.exams.length === 0 ? (
          <EmptyState
            title="No exams yet"
            description="No exams yet. Create one and add the model answers; Parakh grades against them."
            action={
              <Link
                href="/exams/new"
                className="inline-flex h-9 items-center gap-2 rounded-sm bg-ink px-4 text-[13px] font-medium text-surface hover:bg-red-pen"
              >
                <Plus size={15} /> Create exam
              </Link>
            }
          />
        ) : (
          <div className="overflow-x-auto rounded-sm border border-hairline bg-surface">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="h-9 border-b border-hairline bg-paper text-[12px] font-medium uppercase tracking-wide text-ink-muted">
                  <th className="px-4 font-medium">Exam</th>
                  <th className="px-4 font-medium">Subject</th>
                  <th className="px-4 text-right font-medium">Questions</th>
                  <th className="px-4 text-right font-medium">Students</th>
                  <th className="px-4 font-medium">Reviewed</th>
                  <th className="px-4 font-medium">Flags</th>
                  <th className="px-4 text-right font-medium">Open</th>
                </tr>
              </thead>
              <tbody>
                {data.exams.map((exam) => {
                  const pct =
                    exam.total_answers > 0
                      ? Math.round((exam.reviewed_count / exam.total_answers) * 100)
                      : 0;
                  return (
                    <tr
                      key={exam.id}
                      className="h-12 border-b border-hairline text-[14px] last:border-b-0 hover:bg-paper/60"
                    >
                      <td className="px-4 font-medium text-ink">
                        <Link
                          href={`/exams/${exam.id}/review`}
                          className="hover:text-red-pen"
                        >
                          {exam.title}
                        </Link>
                      </td>
                      <td className="px-4 text-[13px] text-ink-muted">{exam.subject}</td>
                      <td className="px-4 text-right font-mono text-[13px] text-ink tabular-nums">
                        {exam.question_count}{" "}
                        <span className="text-ink-muted">({exam.total_marks}m)</span>
                      </td>
                      <td className="px-4 text-right font-mono text-[13px] text-ink tabular-nums">
                        {exam.student_count}
                      </td>
                      <td className="px-4">
                        <div className="flex items-center gap-2.5">
                          <div className="h-1.5 w-20 overflow-hidden rounded-[1px] bg-well">
                            <div
                              className="h-full bg-approved"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className="font-mono text-[12px] text-ink-muted tabular-nums">
                            {exam.reviewed_count}/{exam.total_answers}
                          </span>
                        </div>
                      </td>
                      <td className="px-4">
                        {exam.flagged_count > 0 ? (
                          <span className="inline-flex items-center gap-1 rounded-[2px] border border-red-pen/30 bg-warn px-2 py-0.5 font-mono text-[12px] text-red-pen tabular-nums">
                            <WarningCircle size={12} /> {exam.flagged_count}
                          </span>
                        ) : (
                          <span className="font-mono text-[12px] text-ink-muted">0</span>
                        )}
                      </td>
                      <td className="px-4 text-right">
                        <div className="inline-flex items-center gap-3 text-[13px]">
                          <Link
                            href={`/exams/${exam.id}/sheets`}
                            className="text-ink-muted hover:text-ink"
                          >
                            Sheets
                          </Link>
                          <Link
                            href={`/exams/${exam.id}/review`}
                            className="inline-flex items-center gap-1 font-medium text-red-pen hover:underline"
                          >
                            Review <ArrowRight size={13} />
                          </Link>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </main>
    </div>
  );
}
