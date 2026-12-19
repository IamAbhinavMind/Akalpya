"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, DownloadSimple } from "@phosphor-icons/react";
import { EmptyState, ErrorBanner, Skeleton, StatusChip } from "@/components/ui/primitives";
import type { ReviewPayload } from "@/lib/contracts";
import { effectiveMarks } from "@/lib/logic/marks";

export default function ReportsListPage() {
  const params = useParams<{ examId: string }>();
  const examId = params.examId;

  const { data, isLoading, error, refetch } = useQuery<ReviewPayload>({
    queryKey: ["review", examId],
    queryFn: async () => {
      const res = await fetch(`/api/exams/${examId}/review`);
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error?.message ?? "Could not load student reports.");
      }
      return res.json();
    },
  });

  function handleExportCsv() {
    if (!data) return;
    const qs = [...data.exam.questions].sort((a, b) => a.number - b.number);
    const header = ["Roll No", "Student", ...qs.map((q) => `Q${q.number} (${q.max_marks})`), "Total", "Max"];
    const rows = data.students.map((s) => {
      const byQ = new Map(
        data.items.filter((i) => i.student_id === s.id).map((i) => [i.question_id, i]),
      );
      const qMarks = qs.map((q) => {
        const a = byQ.get(q.id);
        return a ? String(effectiveMarks(a)) : "0";
      });
      return [s.roll_no, `"${s.name.replace(/"/g, '""')}"`, ...qMarks, String(s.total_marks), String(s.max_possible_marks)];
    });
    const csv = [header.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${data.exam.title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-marks.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <main className="mx-auto max-w-[1200px] px-6 py-6">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4 border-b border-hairline pb-4">
        <div>
          <h1 className="font-serif text-[28px] font-medium text-ink">
            Student reports
          </h1>
          <p className="mt-1 text-[14px] text-ink-muted">
            One-page printable A4 learning-gap reports built from each student’s effective marks.
          </p>
        </div>

        {data && data.students.length > 0 ? (
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex h-9 items-center gap-2 rounded-sm border border-hairline bg-surface px-3.5 text-[13px] font-medium text-ink hover:border-ink"
          >
            <DownloadSimple size={15} /> Export marks CSV
          </button>
        ) : null}
      </div>

      {isLoading ? (
        <div className="flex flex-col gap-2">
          <Skeleton className="h-10" />
          <Skeleton className="h-12" />
          <Skeleton className="h-12" />
        </div>
      ) : error ? (
        <ErrorBanner
          title="Could not load student reports"
          message={error.message}
          onRetry={() => refetch()}
        />
      ) : !data || data.students.length === 0 ? (
        <EmptyState
          title="No student reports yet"
          description="Add students and process their answer sheets first."
          action={
            <Link
              href={`/exams/${examId}/sheets`}
              className="inline-flex h-9 items-center rounded-sm bg-ink px-4 text-[13px] font-medium text-surface hover:bg-red-pen"
            >
              Go to sheets
            </Link>
          }
        />
      ) : (
        <div className="overflow-x-auto rounded-sm border border-hairline bg-surface">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="h-9 border-b border-hairline bg-paper text-[12px] uppercase tracking-wide text-ink-muted">
                <th className="px-4 font-medium">Roll No</th>
                <th className="px-4 font-medium">Student</th>
                <th className="px-4 font-medium">Status</th>
                <th className="px-4 text-right font-medium">Score</th>
                <th className="px-4 text-right font-medium">Reviewed</th>
                <th className="px-4 text-right font-medium">Report</th>
              </tr>
            </thead>
            <tbody>
              {data.students.map((student) => {
                const pct =
                  student.max_possible_marks > 0
                    ? Math.round((student.total_marks / student.max_possible_marks) * 100)
                    : 0;
                return (
                  <tr
                    key={student.id}
                    className="h-12 border-b border-hairline text-[14px] last:border-b-0 hover:bg-paper/60"
                  >
                    <td className="px-4 font-mono text-[13px] text-ink-muted tabular-nums">
                      {student.roll_no}
                    </td>
                    <td className="px-4 font-medium text-ink">{student.name}</td>
                    <td className="px-4">
                      <StatusChip status={student.status} flaggedCount={student.flagged_count} />
                    </td>
                    <td className="px-4 text-right font-mono text-[13px] tabular-nums">
                      <span className="font-medium text-ink">
                        {student.total_marks}/{student.max_possible_marks}
                      </span>{" "}
                      <span className="text-ink-muted">({pct}%)</span>
                    </td>
                    <td className="px-4 text-right font-mono text-[13px] text-ink-muted tabular-nums">
                      {student.reviewed_count}/{student.answer_count}
                    </td>
                    <td className="px-4 text-right">
                      <Link
                        href={`/report/${student.id}`}
                        className="inline-flex items-center gap-1 text-[13px] font-medium text-red-pen hover:underline"
                      >
                        View report <ArrowRight size={13} />
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}
