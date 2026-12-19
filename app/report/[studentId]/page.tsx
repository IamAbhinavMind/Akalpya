"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Printer } from "@phosphor-icons/react";
import { ErrorBanner, MarginMark, Skeleton } from "@/components/ui/primitives";
import type { StudentReportPayload } from "@/lib/contracts";

export default function StudentReportPage() {
  const params = useParams<{ studentId: string }>();
  const studentId = params.studentId;

  const { data, isLoading, error, refetch } = useQuery<StudentReportPayload>({
    queryKey: ["report", studentId],
    queryFn: async () => {
      const res = await fetch(`/api/students/${studentId}/report`, {
        method: "POST",
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error?.message ?? "Could not generate report.");
      }
      return res.json();
    },
  });

  if (isLoading) {
    return (
      <div className="mx-auto max-w-[794px] p-8">
        <Skeleton className="h-[900px] w-full" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="mx-auto max-w-[794px] p-8">
        <ErrorBanner
          title="Could not load student report"
          message={error?.message ?? "Report unavailable."}
          onRetry={() => refetch()}
        />
      </div>
    );
  }

  const formattedDate = new Date(data.generated_at).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });

  return (
    <div className="min-h-screen bg-paper py-6">
      {/* Screen-only toolbar */}
      <div className="no-print mx-auto mb-4 flex max-w-[794px] items-center justify-between px-4">
        <Link
          href={`/exams/${data.exam.id}/reports`}
          className="inline-flex items-center gap-1.5 text-[13px] text-ink-muted hover:text-ink"
        >
          <ArrowLeft size={14} /> Back to reports
        </Link>
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex h-9 items-center gap-2 rounded-sm bg-ink px-4 text-[13px] font-medium text-surface hover:bg-red-pen"
        >
          <Printer size={15} /> Download PDF
        </button>
      </div>

      {/* A4 Sheet */}
      <main>
      <article className="print-sheet mx-auto max-w-[794px] rounded-sm border border-hairline bg-surface px-10 py-9 text-ink">
        {/* Header */}
        <header className="flex items-start justify-between border-b border-ink pb-5">
          <div>
            <div className="flex items-baseline gap-2">
              <span className="font-serif text-[24px] font-semibold tracking-tight">
                Parakh
              </span>
              <span className="font-serif text-[18px] text-red-pen">परख</span>
              <span className="ml-2 text-[12px] uppercase tracking-wider text-ink-muted">
                Learning-gap report
              </span>
            </div>
            <h1 className="mt-3 font-serif text-[28px] font-medium leading-tight">
              {data.student.name}
            </h1>
            <p className="mt-1 text-[13px] text-ink-muted">
              Roll No:{" "}
              <span className="font-mono text-ink tabular-nums">
                {data.student.roll_no}
              </span>{" "}
              · {data.exam.title} ({data.exam.subject}) · {formattedDate}
            </p>
          </div>

          <div className="flex flex-col items-center">
            <MarginMark
              marks={data.total_marks}
              maxMarks={data.max_possible_marks}
              size="lg"
            />
            <span className="mt-1 font-mono text-[12px] font-medium text-ink tabular-nums">
              {data.percentage}%
            </span>
          </div>
        </header>

        {data.unapproved_count > 0 ? (
          <p className="mt-4 rounded-[2px] border border-red-pen/30 bg-warn px-3 py-1.5 text-[12px] text-ink">
            Note: {data.unapproved_count} answer{data.unapproved_count === 1 ? "" : "s"} pending final teacher approval; provisional AI marks are included.
          </p>
        ) : null}

        {/* Per-question breakdown */}
        <section className="mt-6">
          <h2 className="mb-2.5 text-[12px] font-semibold uppercase tracking-wider text-ink-muted">
            Question-wise feedback
          </h2>
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-hairline text-[11px] uppercase tracking-wide text-ink-muted">
                <th className="w-12 py-2 font-medium">Q#</th>
                <th className="w-32 py-2 font-medium">Topic</th>
                <th className="w-20 py-2 text-right font-medium">Marks</th>
                <th className="py-2 pl-4 font-medium">Feedback</th>
              </tr>
            </thead>
            <tbody>
              {data.questions.map((q) => (
                <tr
                  key={q.number}
                  className="print-avoid-break border-b border-hairline align-top text-[13px]"
                >
                  <td className="py-2.5 font-mono font-medium tabular-nums">
                    Q{q.number}
                  </td>
                  <td className="py-2.5 text-ink-muted">{q.topic}</td>
                  <td className="py-2.5 text-right font-mono font-semibold text-red-pen tabular-nums">
                    {q.effective_marks}/{q.max_marks}
                  </td>
                  <td className="py-2.5 pl-4 leading-snug text-ink">
                    {q.feedback}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        {/* Strengths & Learning Gaps */}
        <section className="print-avoid-break mt-7 grid grid-cols-1 gap-6 md:grid-cols-2">
          <div className="rounded-sm border border-hairline bg-paper p-4">
            <h2 className="mb-2 text-[12px] font-semibold uppercase tracking-wider text-approved">
              Strengths
            </h2>
            <ul className="flex flex-col gap-2 text-[13px] leading-relaxed text-ink">
              {data.report.strengths.map((s, idx) => (
                <li key={idx} className="border-l-2 border-approved pl-2.5">
                  {s}
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-sm border border-hairline bg-paper p-4">
            <h2 className="mb-2 text-[12px] font-semibold uppercase tracking-wider text-red-pen">
              Focus areas & next steps
            </h2>
            {data.report.gaps.length === 0 ? (
              <p className="text-[13px] text-ink-muted">
                No major learning gaps identified in this assessment.
              </p>
            ) : (
              <ul className="flex flex-col gap-3 text-[13px] leading-snug">
                {data.report.gaps.map((gap, idx) => (
                  <li key={idx} className="border-l-2 border-red-pen pl-2.5">
                    <p className="font-semibold text-ink">{gap.topic}</p>
                    <p className="text-ink-muted">{gap.issue}</p>
                    <p className="mt-0.5 text-ink">
                      <span className="font-medium">Next step:</span> {gap.next_step}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        <footer className="mt-8 flex items-center justify-between border-t border-hairline pt-3 text-[11px] text-ink-muted">
          <span>Prepared with Parakh (परख) · Rubric-calibrated &amp; teacher-verified assessment</span>
          <span className="font-mono tabular-nums">
            Total {data.total_marks} / {data.max_possible_marks} ({data.percentage}%)
          </span>
        </footer>
      </article>
      </main>
    </div>
  );
}
