"use client";

import * as React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { CaretDown, CaretRight, ShieldCheck, UploadSimple, WarningCircle, Waves } from "@phosphor-icons/react";
import { useToast } from "@/components/providers";
import { CompareDialog } from "@/components/review/CompareDialog";
import { EmptyState, ErrorBanner, Skeleton } from "@/components/ui/primitives";
import type { CalibrationSummary, EvalMetrics, Insights, SimilarityPair } from "@/lib/contracts";

function StatTile({
  label,
  value,
  sub,
}: {
  label: string;
  value: string;
  sub?: string;
}) {
  return (
    <div className="rounded-sm border border-hairline bg-surface p-4">
      <span className="block text-[12px] font-medium uppercase tracking-wide text-ink-muted">
        {label}
      </span>
      <span className="mt-1 block font-mono text-[28px] font-medium leading-none text-ink tabular-nums">
        {value}
      </span>
      {sub ? (
        <span className="mt-1.5 block font-mono text-[12px] text-ink-muted tabular-nums">
          {sub}
        </span>
      ) : null}
    </div>
  );
}

function Histogram({
  bins,
}: {
  bins: Insights["distribution"];
}) {
  const maxCount = Math.max(1, ...bins.map((b) => b.count));

  return (
    <div className="rounded-sm border border-hairline bg-surface p-5">
      <h2 className="font-serif text-[20px] font-medium text-ink">
        Score distribution
      </h2>
      <p className="mt-0.5 text-[13px] text-ink-muted">
        Share of students across 10 percentage bands using effective marks.
      </p>

      <div className="mt-5 flex h-44 items-end gap-2 border-b border-hairline pb-1">
        {bins.map((bin) => {
          const heightPct = bin.count > 0 ? Math.max(10, (bin.count / maxCount) * 100) : 0;
          return (
            <div key={bin.label} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
              <span className="font-mono text-[11px] font-medium text-ink tabular-nums">
                {bin.count > 0 ? bin.count : ""}
              </span>
              <div
                className="w-full rounded-t-[2px] bg-ink transition-all duration-150"
                style={{ height: `${heightPct}%` }}
                title={`${bin.label}: ${bin.count} student${bin.count === 1 ? "" : "s"}`}
              />
            </div>
          );
        })}
      </div>
      <div className="mt-1.5 flex gap-2">
        {bins.map((bin) => (
          <span
            key={bin.label}
            className="flex-1 truncate text-center font-mono text-[10px] text-ink-muted tabular-nums"
          >
            {bin.label.replace("–", "-")}
          </span>
        ))}
      </div>
    </div>
  );
}

function QuestionBars({
  questions,
}: {
  questions: Insights["per_question"];
}) {
  return (
    <div className="rounded-sm border border-hairline bg-surface p-5">
      <h2 className="font-serif text-[20px] font-medium text-ink">
        Per-question averages
      </h2>
      <p className="mt-0.5 text-[13px] text-ink-muted">
        Average score percentage per question with mean marks.
      </p>

      <div className="mt-4 flex flex-col gap-3">
        {questions.map((q) => {
          const isLow = q.avg_pct < 60;
          return (
            <div key={q.number} className="flex items-center gap-3">
              <div className="w-28 shrink-0">
                <span className="font-mono text-[13px] font-medium text-ink tabular-nums">
                  Q{q.number}
                </span>
                <span className="ml-2 truncate text-[12px] text-ink-muted">
                  {q.topic}
                </span>
              </div>
              <div className="relative h-5 flex-1 rounded-[2px] bg-well">
                <div
                  className={`h-full rounded-[2px] transition-all duration-150 ${
                    isLow ? "bg-red-pen" : "bg-ink"
                  }`}
                  style={{ width: `${Math.min(100, q.avg_pct)}%` }}
                />
              </div>
              <div className="w-24 shrink-0 text-right font-mono text-[12px] tabular-nums">
                <span className={isLow ? "font-semibold text-red-pen" : "text-ink"}>
                  {q.avg_pct}%
                </span>
                <span className="ml-1.5 text-ink-muted">
                  ({q.avg_marks}/{q.max_marks})
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function InsightsPage() {
  const params = useParams<{ examId: string }>();
  const examId = params.examId;
  const toast = useToast();
  const csvInputRef = React.useRef<HTMLInputElement>(null);
  const [expandedTopics, setExpandedTopics] = React.useState<Set<string>>(new Set());
  const [activePair, setActivePair] = React.useState<SimilarityPair | null>(null);
  const [csvEval, setCsvEval] = React.useState<EvalMetrics | null>(null);

  const { data, isLoading, error, refetch } = useQuery<Insights>({
    queryKey: ["insights", examId],
    queryFn: async () => {
      const res = await fetch(`/api/exams/${examId}/insights`);
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error?.message ?? "Could not load analytics.");
      }
      return res.json();
    },
  });

  const { data: calibration } = useQuery<CalibrationSummary>({
    queryKey: ["calibration", examId],
    queryFn: async () => {
      const res = await fetch(`/api/exams/${examId}/calibration`);
      if (!res.ok) throw new Error("Could not load calibration summary.");
      return res.json();
    },
  });

  const { data: evalData } = useQuery<EvalMetrics>({
    queryKey: ["eval", examId],
    queryFn: async () => {
      const res = await fetch(`/api/exams/${examId}/eval`);
      if (!res.ok) throw new Error("Could not load accuracy metrics.");
      return res.json();
    },
  });

  const activeEval = csvEval ?? evalData ?? null;

  async function handleCsvUpload(file: File | undefined) {
    if (!file) return;
    try {
      const raw = await file.text();
      const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      const rows = lines.slice(1).map((line) => {
        const [student = "", q = "", m = ""] = line.split(",").map((s) => s.trim());
        return { student, question: Number(q), marks: Number(m) };
      }).filter((r) => r.student && Number.isFinite(r.question) && Number.isFinite(r.marks));

      if (rows.length === 0) {
        toast.push("CSV had no valid rows. Expected header: student,question,marks", "error");
        return;
      }

      const res = await fetch(`/api/exams/${examId}/eval`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rows }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(body?.error?.message ?? "CSV evaluation failed.");
      setCsvEval(body as EvalMetrics);
      toast.push(`Evaluated ${body.compared_count} blind teacher marks from CSV.`, "success");
    } catch (err) {
      toast.push(err instanceof Error ? err.message : "Could not parse CSV.", "error");
    } finally {
      if (csvInputRef.current) csvInputRef.current.value = "";
    }
  }

  function toggleTopic(topic: string) {
    setExpandedTopics((prev) => {
      const next = new Set(prev);
      if (next.has(topic)) next.delete(topic);
      else next.add(topic);
      return next;
    });
  }

  const unapprovedCount = data
    ? data.summary.total_answers - data.summary.reviewed
    : 0;

  return (
    <main className="mx-auto max-w-[1440px] px-6 py-6">
      <div className="mb-6 border-b border-hairline pb-4">
        <h1 className="font-serif text-[28px] font-medium text-ink">
          Class insights
        </h1>
        <p className="mt-1 text-[14px] text-ink-muted">
          Score spread, weak topics, missed rubric criteria, and similar-answer pairs to review.
        </p>
      </div>

      {isLoading ? (
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-4 gap-4">
            <Skeleton className="h-24" />
            <Skeleton className="h-24" />
            <Skeleton className="h-24" />
            <Skeleton className="h-24" />
          </div>
          <Skeleton className="h-64" />
        </div>
      ) : error ? (
        <ErrorBanner
          title="Could not load insights"
          message={error.message}
          onRetry={() => refetch()}
        />
      ) : !data || data.summary.students === 0 ? (
        <EmptyState
          title="No graded scripts yet"
          description="Process at least one student sheet to compute averages, weak topics, and similarity flags."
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
        <div className="flex flex-col gap-6">
          {unapprovedCount > 0 ? (
            <div className="flex items-center justify-between gap-4 rounded-sm border border-red-pen/30 bg-warn px-4 py-2.5 text-[13px]">
              <span className="flex items-center gap-2 text-ink">
                <WarningCircle size={16} className="shrink-0 text-red-pen" />
                {unapprovedCount} answer{unapprovedCount === 1 ? " is" : "s are"} not yet
                approved; numbers use AI marks for those.
              </span>
              <Link
                href={`/exams/${examId}/review`}
                className="font-medium text-red-pen hover:underline"
              >
                Open review
              </Link>
            </div>
          ) : null}

          {/* Dual Metric Honesty Card — AI vs Teacher MAE + Flag Recall */}
          {activeEval ? (
            <section className="rounded-sm border border-ink/25 bg-surface p-5">
              <div className="mb-4 flex flex-wrap items-start justify-between gap-3 border-b border-hairline pb-3">
                <div>
                  <div className="flex items-center gap-2 text-approved">
                    <ShieldCheck size={16} weight="bold" />
                    <span className="font-mono text-[11px] font-semibold uppercase tracking-wider">
                      Honest Accuracy Benchmark · Dual Metric Eval
                    </span>
                  </div>
                  <h2 className="mt-0.5 font-serif text-[20px] font-medium text-ink">
                    AI vs Teacher agreement &amp; flag recall
                  </h2>
                  <p className="mt-0.5 text-[12px] text-ink-muted">
                    Source:{" "}
                    <strong>
                      {activeEval.source === "csv_upload"
                        ? "Blind teacher_marks.csv upload"
                        : "Teacher-approved scripts in this exam"}
                    </strong>{" "}
                    ({activeEval.compared_count} answers compared)
                  </p>
                </div>

                <div>
                  <input
                    ref={csvInputRef}
                    type="file"
                    accept=".csv,text/csv"
                    className="sr-only"
                    onChange={(e) => void handleCsvUpload(e.target.files?.[0])}
                  />
                  <button
                    type="button"
                    onClick={() => csvInputRef.current?.click()}
                    className="inline-flex h-8 items-center gap-1.5 rounded-[2px] border border-hairline bg-paper px-3 text-[12px] font-medium text-ink hover:border-ink"
                  >
                    <UploadSimple size={13} /> Upload teacher_marks.csv
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                <div className="rounded-sm border border-hairline bg-paper p-3.5">
                  <span className="block text-[11px] font-medium uppercase tracking-wide text-ink-muted">
                    AI vs Teacher MAE
                  </span>
                  <span className="mt-1 block font-mono text-[24px] font-medium text-ink tabular-nums">
                    ±{activeEval.mae.toFixed(2)}
                  </span>
                  <span className="text-[11px] text-ink-muted">marks avg difference</span>
                </div>
                <div className="rounded-sm border border-hairline bg-paper p-3.5">
                  <span className="block text-[11px] font-medium uppercase tracking-wide text-ink-muted">
                    Within ±0.5 mark
                  </span>
                  <span className="mt-1 block font-mono text-[24px] font-medium text-approved tabular-nums">
                    {activeEval.within_half_pct}%
                  </span>
                  <span className="text-[11px] text-ink-muted">close teacher match</span>
                </div>
                <div className="rounded-sm border border-hairline bg-paper p-3.5">
                  <span className="block text-[11px] font-medium uppercase tracking-wide text-ink-muted">
                    Flag recall (diff ≥ 1)
                  </span>
                  <span className="mt-1 block font-mono text-[24px] font-medium text-red-pen tabular-nums">
                    {activeEval.flag_recall_pct}%
                  </span>
                  <span className="font-mono text-[11px] text-ink-muted tabular-nums">
                    {activeEval.big_disagreements_flagged}/{activeEval.big_disagreements} misses flagged
                  </span>
                </div>
                <div className="rounded-sm border border-hairline bg-paper p-3.5">
                  <span className="block text-[11px] font-medium uppercase tracking-wide text-ink-muted">
                    Teacher edit rate
                  </span>
                  <span className="mt-1 block font-mono text-[24px] font-medium text-ink tabular-nums">
                    {activeEval.teacher_edit_rate_pct}%
                  </span>
                  <span className="text-[11px] text-ink-muted">marks adjusted by faculty</span>
                </div>
              </div>

              {/* IJSREM (Feb 2025) 4-Class Metrics Strip */}
              {activeEval.classification_accuracy_pct !== undefined ? (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-sm border border-hairline bg-paper px-4 py-2.5 font-mono text-[12px] tabular-nums">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
                    IJSREM 4-Class Metrics:
                  </span>
                  <div className="flex flex-wrap items-center gap-4 text-ink">
                    <span>
                      Accuracy:{" "}
                      <strong className="text-approved">
                        {activeEval.classification_accuracy_pct}%
                      </strong>
                    </span>
                    <span>
                      Precision: <strong>{activeEval.macro_precision_pct}%</strong>
                    </span>
                    <span>
                      Recall: <strong>{activeEval.macro_recall_pct}%</strong>
                    </span>
                    <span>
                      F1-Score: <strong className="text-red-pen">{activeEval.macro_f1_pct}%</strong>
                    </span>
                  </div>
                </div>
              ) : null}
            </section>
          ) : null}

          {/* Five stat tiles including live Rubric Ripple Consistency Score */}
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
            <StatTile
              label="Class mean"
              value={`${data.summary.mean}`}
              sub={`of ${data.summary.max_possible} marks`}
            />
            <StatTile
              label="Median"
              value={`${data.summary.median}`}
              sub={`${data.summary.students} students`}
            />
            <StatTile
              label="Highest"
              value={`${data.summary.max}`}
              sub={`lowest score: ${data.summary.min}`}
            />
            <StatTile
              label="Reviewed"
              value={`${data.summary.reviewed}/${data.summary.total_answers}`}
              sub="teacher approved"
            />
            <StatTile
              label="Consistency"
              value={`${calibration?.consistency_score ?? 100}%`}
              sub={`${calibration?.total_events ?? 0} ripple rule${calibration?.total_events === 1 ? "" : "s"}`}
            />
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Histogram bins={data.distribution} />
            <QuestionBars questions={data.per_question} />
          </div>

          {/* Weak topics list */}
          <section className="rounded-sm border border-hairline bg-surface">
            <div className="border-b border-hairline px-5 py-4">
              <h2 className="font-serif text-[20px] font-medium text-ink">
                Topics and most-missed rubric points
              </h2>
              <p className="mt-0.5 text-[13px] text-ink-muted">
                Topics scoring 10+ points below the class average, or among the lowest two, are marked weak. Teacher-overridden answers are excluded from rubric miss counts.
              </p>
            </div>
            <ul>
              {data.topics.map((topic) => {
                const expanded = expandedTopics.has(topic.topic);
                return (
                  <li key={topic.topic} className="border-b border-hairline last:border-b-0">
                    <button
                      type="button"
                      onClick={() => toggleTopic(topic.topic)}
                      className="flex w-full items-center justify-between px-5 py-3 text-left transition-colors hover:bg-paper/60"
                    >
                      <div className="flex items-center gap-2.5">
                        {expanded ? (
                          <CaretDown size={14} className="text-ink-muted" />
                        ) : (
                          <CaretRight size={14} className="text-ink-muted" />
                        )}
                        <span className="text-[14px] font-medium text-ink">
                          {topic.topic}
                        </span>
                        {topic.weak ? (
                          <span className="rounded-[2px] border border-red-pen/30 bg-warn px-1.5 py-0.5 text-[11px] font-medium text-red-pen">
                            Weak topic
                          </span>
                        ) : null}
                      </div>
                      <span
                        className={`font-mono text-[13px] tabular-nums ${
                          topic.weak ? "font-semibold text-red-pen" : "text-ink"
                        }`}
                      >
                        {topic.avg_pct}%
                      </span>
                    </button>

                    {expanded ? (
                      <div className="border-t border-hairline bg-paper px-10 py-3">
                        {topic.most_missed.length === 0 ? (
                          <p className="text-[13px] text-ink-muted">
                            No missed rubric points recorded.
                          </p>
                        ) : (
                          <ul className="flex flex-col gap-1.5">
                            {topic.most_missed.map((pt) => (
                              <li
                                key={pt.text}
                                className="flex items-baseline justify-between gap-4 text-[13px]"
                              >
                                <span className="text-ink">{pt.text}</span>
                                <span className="shrink-0 font-mono text-[12px] text-red-pen tabular-nums">
                                  {pt.missed} of {pt.of} students
                                </span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </section>

          {/* Rubric Ripple — Answer Clusters & Calibration Audit Log (USP) */}
          {calibration ? (
            <section className="rounded-sm border border-hairline bg-surface">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline px-5 py-4">
                <div>
                  <div className="flex items-center gap-2 text-red-pen">
                    <Waves size={16} weight="bold" />
                    <span className="font-mono text-[11px] font-semibold uppercase tracking-wider">
                      Rubric Ripple · Live Calibration
                    </span>
                  </div>
                  <h2 className="mt-0.5 font-serif text-[20px] font-medium text-ink">
                    Calibration log &amp; rubric clusters
                  </h2>
                  <p className="mt-0.5 text-[13px] text-ink-muted">
                    Adjust any rubric criterion once inside Review and ripple that standard across every similar script in the class.
                  </p>
                </div>
                <span className="rounded-[2px] border border-approved/30 bg-paper px-3 py-1 font-mono text-[12px] font-medium text-approved tabular-nums">
                  {calibration.consistency_score}% consistency
                </span>
              </div>

              <div className="grid grid-cols-1 gap-0 lg:grid-cols-2">
                {/* Calibration events log */}
                <div className="border-b border-hairline p-5 lg:border-b-0 lg:border-r">
                  <h3 className="mb-3 text-[12px] font-semibold uppercase tracking-wide text-ink-muted">
                    Applied calibration rules ({calibration.events.length})
                  </h3>
                  {calibration.events.length === 0 ? (
                    <p className="text-[13px] text-ink-muted">
                      No ripple calibrations applied yet. Use the <strong>Ripple</strong> button next to any rubric point in Review to sync marking across scripts.
                    </p>
                  ) : (
                    <ul className="flex flex-col gap-3">
                      {calibration.events.map((ev) => (
                        <li
                          key={ev.id}
                          className="rounded-sm border border-hairline bg-paper p-3 text-[13px]"
                        >
                          <div className="flex items-baseline justify-between gap-2">
                            <span className="font-medium text-ink">
                              Q{ev.question_number} · {ev.rubric_text}
                            </span>
                            <span className="shrink-0 font-mono text-[12px] font-semibold text-red-pen tabular-nums">
                              {ev.previous_awarded !== null ? `${ev.previous_awarded} → ` : ""}
                              {ev.new_awarded}
                            </span>
                          </div>
                          {ev.note ? (
                            <p className="mt-1 text-[12px] text-ink-muted">{ev.note}</p>
                          ) : null}
                          <p className="mt-1.5 font-mono text-[11px] text-ink-muted tabular-nums">
                            {ev.created_by_name} · {ev.affected_count} script
                            {ev.affected_count === 1 ? "" : "s"} recalibrated
                          </p>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {/* Rubric outcome clusters */}
                <div className="p-5">
                  <h3 className="mb-3 text-[12px] font-semibold uppercase tracking-wide text-ink-muted">
                    Answer clusters by rubric outcome
                  </h3>
                  <div className="flex flex-col gap-3">
                    {calibration.clusters_by_question.slice(0, 3).map((qGroup) => (
                      <div key={qGroup.question_id} className="rounded-sm border border-hairline bg-paper p-3">
                        <p className="mb-2 font-mono text-[11px] font-semibold uppercase text-ink-muted">
                          Q{qGroup.question_number} · {qGroup.topic}
                        </p>
                        <ul className="flex flex-col gap-1.5 text-[12px]">
                          {qGroup.clusters.slice(0, 3).map((cl) => (
                            <li
                              key={cl.cluster_key}
                              className="flex items-center justify-between gap-2"
                            >
                              <span className="truncate text-ink">{cl.label}</span>
                              <span className="shrink-0 font-mono text-ink-muted tabular-nums">
                                {cl.student_count} student{cl.student_count === 1 ? "" : "s"} · avg{" "}
                                {cl.avg_marks}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </section>
          ) : null}

          {/* Similar-answers table */}
          <section className="rounded-sm border border-hairline bg-surface">
            <div className="border-b border-hairline px-5 py-4">
              <h2 className="font-serif text-[20px] font-medium text-ink">
                Similar answers, review
              </h2>
              <p className="mt-0.5 text-[13px] text-ink-muted">
                Pairs at or above the cosine similarity threshold (answers of 25+ words). Model-answer similarity is shown beside each student to avoid false accusations.
              </p>
            </div>
            {data.similar_pairs.length === 0 ? (
              <p className="px-5 py-6 text-[13px] text-ink-muted">
                No suspiciously similar answer pairs found.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr className="h-9 border-b border-hairline bg-paper text-[12px] uppercase tracking-wide text-ink-muted">
                      <th className="px-5 font-medium">Question</th>
                      <th className="px-5 font-medium">Student A (vs model)</th>
                      <th className="px-5 font-medium">Student B (vs model)</th>
                      <th className="px-5 text-right font-medium">Pair similarity</th>
                      <th className="px-5 text-right font-medium">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.similar_pairs.map((pair, idx) => (
                      <tr
                        key={`${pair.question_id}-${idx}`}
                        className="h-11 border-b border-hairline text-[13px] last:border-b-0"
                      >
                        <td className="px-5 font-mono tabular-nums">
                          Q{pair.question_number}{" "}
                          <span className="font-sans text-ink-muted">
                            {pair.question_topic}
                          </span>
                        </td>
                        <td className="px-5">
                          <span className="font-medium text-ink">
                            {pair.student_a.name}
                          </span>{" "}
                          <span className="font-mono text-[12px] text-ink-muted tabular-nums">
                            ({Math.round(pair.student_a.model_similarity * 100)}%)
                          </span>
                        </td>
                        <td className="px-5">
                          <span className="font-medium text-ink">
                            {pair.student_b.name}
                          </span>{" "}
                          <span className="font-mono text-[12px] text-ink-muted tabular-nums">
                            ({Math.round(pair.student_b.model_similarity * 100)}%)
                          </span>
                        </td>
                        <td className="px-5 text-right font-mono font-semibold text-red-pen tabular-nums">
                          {Math.round(pair.similarity * 100)}%
                        </td>
                        <td className="px-5 text-right">
                          <div className="inline-flex items-center gap-3">
                            <button
                              type="button"
                              onClick={() => setActivePair(pair)}
                              className="font-medium text-ink hover:text-red-pen"
                            >
                              Compare
                            </button>
                            <Link
                              href={`/exams/${examId}/review?student=${pair.student_a.id}&q=${pair.question_number}&filter=all`}
                              className="text-red-pen hover:underline"
                            >
                              Review
                            </Link>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      <CompareDialog
        open={activePair !== null}
        onOpenChange={(open) => {
          if (!open) setActivePair(null);
        }}
        questionNumber={activePair?.question_number ?? 1}
        studentName={activePair?.student_a.name ?? ""}
        studentTranscript={activePair?.student_a.transcript ?? ""}
        peer={
          activePair
            ? {
                student_id: activePair.student_b.id,
                student_name: activePair.student_b.name,
                roll_no: activePair.student_b.roll_no,
                answer_id: activePair.student_b.answer_id,
                transcript: activePair.student_b.transcript,
                similarity: activePair.similarity,
                peer_model_similarity: activePair.student_b.model_similarity,
                self_model_similarity: activePair.student_a.model_similarity,
              }
            : null
        }
      />
    </main>
  );
}
