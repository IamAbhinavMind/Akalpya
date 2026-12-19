"use client";

import * as React from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowClockwise,
  CaretLeft,
  CaretRight,
  Check,
  Copy,
  Minus,
  PencilSimple,
  Plus,
  Waves,
  X,
} from "@phosphor-icons/react";
import { CompareDialog } from "@/components/review/CompareDialog";
import { RubricRippleDialog } from "@/components/review/RubricRippleDialog";
import { ScanViewer } from "@/components/review/ScanViewer";
import { useToast } from "@/components/providers";
import {
  ConfidenceMeter,
  EmptyState,
  ErrorBanner,
  FlagBadge,
  Kbd,
  MarginMark,
  Skeleton,
} from "@/components/ui/primitives";
import type { AnswerPatch, ReviewAnswerItem, ReviewPayload } from "@/lib/contracts";
import { clamp, effectiveMarks } from "@/lib/logic/marks";

type FilterMode = "flagged" | "all" | "approved";

function renderTranscriptWithIllegible(text: string) {
  const parts = text.split(/(\[illegible\])/gi);
  return parts.map((part, idx) =>
    /^\[illegible\]$/i.test(part) ? (
      <mark
        key={idx}
        className="rounded-[2px] border border-red-pen/30 bg-warn px-1 font-mono text-[12px] text-red-pen"
      >
        {part}
      </mark>
    ) : (
      <React.Fragment key={idx}>{part}</React.Fragment>
    ),
  );
}

function ReviewWorkspace() {
  const params = useParams<{ examId: string }>();
  const examId = params.examId;
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const toast = useToast();

  const urlFilter = (searchParams.get("filter") as FilterMode | null) ?? "flagged";
  const urlStudent = searchParams.get("student");
  const urlQ = searchParams.get("q");

  const [filter, setFilter] = React.useState<FilterMode>(
    urlFilter === "all" || urlFilter === "approved" ? urlFilter : "flagged",
  );
  const [editingTranscript, setEditingTranscript] = React.useState(false);
  const [draftTranscript, setDraftTranscript] = React.useState("");
  const [activePageNo, setActivePageNo] = React.useState(1);
  const [compareOpen, setCompareOpen] = React.useState(false);
  const [rippleTarget, setRippleTarget] = React.useState<{
    rubricId: string;
    rubricText: string;
    rubricMaxMarks: number;
    initialAwarded: number;
  } | null>(null);
  const [helpOpen, setHelpOpen] = React.useState(false);
  const [regrading, setRegrading] = React.useState(false);
  const transcriptRef = React.useRef<HTMLTextAreaElement>(null);

  const { data, isLoading, error, refetch } = useQuery<ReviewPayload>({
    queryKey: ["review", examId],
    queryFn: async () => {
      const res = await fetch(`/api/exams/${examId}/review`);
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error?.message ?? "Could not load review queue.");
      }
      return res.json();
    },
  });

  const filteredItems = React.useMemo(() => {
    if (!data) return [];
    if (filter === "flagged") {
      return data.items.filter(
        (i) => i.flags.length > 0 && i.review_status !== "approved",
      );
    }
    if (filter === "approved") {
      return data.items.filter((i) => i.review_status === "approved");
    }
    return data.items;
  }, [data, filter]);

  const activeItem: ReviewAnswerItem | null = React.useMemo(() => {
    if (!data) return null;
    if (urlStudent && urlQ) {
      const matched = data.items.find(
        (i) => i.student_id === urlStudent && String(i.question_number) === urlQ,
      );
      if (matched) return matched;
    }
    if (urlStudent) {
      const fromFiltered = filteredItems.find((i) => i.student_id === urlStudent);
      if (fromFiltered) return fromFiltered;
      const fromAll = data.items.find((i) => i.student_id === urlStudent);
      if (fromAll) return fromAll;
    }
    return filteredItems[0] ?? data.items[0] ?? null;
  }, [data, filteredItems, urlStudent, urlQ]);

  const activeQuestion = React.useMemo(() => {
    if (!data || !activeItem) return null;
    return data.exam.questions.find((q) => q.id === activeItem.question_id) ?? null;
  }, [data, activeItem]);

  const activeStudent = React.useMemo(() => {
    if (!data || !activeItem) return null;
    return data.students.find((s) => s.id === activeItem.student_id) ?? null;
  }, [data, activeItem]);

  const studentRailItems = React.useMemo(() => {
    if (!data || !activeItem) return [];
    return data.items
      .filter((i) => i.student_id === activeItem.student_id)
      .sort((a, b) => a.question_number - b.question_number);
  }, [data, activeItem]);

  // Sync draft transcript & active scan page when active answer changes
  React.useEffect(() => {
    if (!activeItem) return;
    setDraftTranscript(activeItem.transcript);
    setEditingTranscript(false);
    setActivePageNo(activeItem.page_refs[0] ?? 1);
  }, [activeItem]);

  const selectItem = React.useCallback(
    (item: ReviewAnswerItem, nextFilter: FilterMode = filter) => {
      const qp = new URLSearchParams();
      qp.set("student", item.student_id);
      qp.set("q", String(item.question_number));
      qp.set("filter", nextFilter);
      router.replace(`/exams/${examId}/review?${qp.toString()}`, { scroll: false });
    },
    [examId, filter, router],
  );

  const changeFilter = React.useCallback(
    (next: FilterMode) => {
      setFilter(next);
      const qp = new URLSearchParams(searchParams.toString());
      qp.set("filter", next);
      router.replace(`/exams/${examId}/review?${qp.toString()}`, { scroll: false });
    },
    [examId, router, searchParams],
  );

  // Optimistic PATCH mutation
  const patchMutation = useMutation({
    mutationFn: async ({
      answerId,
      patch,
    }: {
      answerId: string;
      patch: AnswerPatch;
    }) => {
      const res = await fetch(`/api/answers/${answerId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error?.message ?? "Could not save change.");
      }
      return res.json();
    },
    onMutate: async ({ answerId, patch }) => {
      await queryClient.cancelQueries({ queryKey: ["review", examId] });
      const previous = queryClient.getQueryData<ReviewPayload>(["review", examId]);
      if (previous) {
        const nextItems = previous.items.map((item) => {
          if (item.id !== answerId) return item;
          return {
            ...item,
            transcript: patch.transcript ?? item.transcript,
            transcript_edited:
              patch.transcript !== undefined && patch.transcript !== item.transcript
                ? true
                : item.transcript_edited,
            marks_final:
              patch.marks_final !== undefined ? patch.marks_final : item.marks_final,
            review_status: patch.review_status ?? item.review_status,
          };
        });
        queryClient.setQueryData<ReviewPayload>(["review", examId], {
          ...previous,
          items: nextItems,
          summary: {
            ...previous.summary,
            reviewed_answers: nextItems.filter((i) => i.review_status === "approved")
              .length,
          },
        });
      }
      return { previous };
    },
    onError: (err, _vars, ctx) => {
      if (ctx?.previous) {
        queryClient.setQueryData(["review", examId], ctx.previous);
      }
      toast.push(err instanceof Error ? err.message : "Could not save change.", "error");
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["review", examId] });
      queryClient.invalidateQueries({ queryKey: ["insights", examId] });
    },
  });

  const navigateQueue = React.useCallback(
    (delta: 1 | -1) => {
      const list = filteredItems.length > 0 ? filteredItems : (data?.items ?? []);
      if (list.length === 0 || !activeItem) return;
      const idx = list.findIndex((i) => i.id === activeItem.id);
      const nextIdx =
        idx === -1 ? 0 : (idx + delta + list.length) % list.length;
      const target = list[nextIdx];
      if (target) selectItem(target);
    },
    [activeItem, data?.items, filteredItems, selectItem],
  );

  const handleSaveTranscript = React.useCallback(() => {
    if (!activeItem) return;
    if (draftTranscript !== activeItem.transcript) {
      patchMutation.mutate({
        answerId: activeItem.id,
        patch: { transcript: draftTranscript },
      });
      toast.push("Transcript saved. Re-grade to update AI marks.", "default");
    }
    setEditingTranscript(false);
  }, [activeItem, draftTranscript, patchMutation, toast]);

  const handleRegrade = React.useCallback(async () => {
    if (!activeItem) return;
    setRegrading(true);
    try {
      if (draftTranscript !== activeItem.transcript) {
        await patchMutation.mutateAsync({
          answerId: activeItem.id,
          patch: { transcript: draftTranscript },
        });
      }
      const res = await fetch(`/api/answers/${activeItem.id}/regrade`, {
        method: "POST",
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error?.message ?? "Re-grade failed.");
      }
      await queryClient.invalidateQueries({ queryKey: ["review", examId] });
      toast.push("Answer re-graded against the rubric.", "success");
    } catch (err) {
      toast.push(err instanceof Error ? err.message : "Re-grade failed.", "error");
    } finally {
      setRegrading(false);
    }
  }, [activeItem, draftTranscript, examId, patchMutation, queryClient, toast]);

  const handleApproveAndAdvance = React.useCallback(() => {
    if (!activeItem) return;
    const finalMark = effectiveMarks(activeItem);
    patchMutation.mutate({
      answerId: activeItem.id,
      patch: {
        review_status: "approved",
        marks_final: finalMark,
      },
    });
    toast.push(`Approved Q${activeItem.question_number} (${activeItem.student_name}).`, "success");
    navigateQueue(1);
  }, [activeItem, navigateQueue, patchMutation, toast]);

  const handleAdjustMark = React.useCallback(
    (delta: number) => {
      if (!activeItem || !activeQuestion) return;
      const current = effectiveMarks(activeItem);
      const next = clamp(
        Math.round((current + delta) * 2) / 2,
        0,
        activeQuestion.max_marks,
      );
      patchMutation.mutate({
        answerId: activeItem.id,
        patch: { marks_final: next },
      });
    },
    [activeItem, activeQuestion, patchMutation],
  );

  // Keyboard shortcuts (PRD §7.4): J/K, A, E, R, [, ], ?
  React.useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.isContentEditable;

      if (e.key === "?" && !isTyping) {
        e.preventDefault();
        setHelpOpen((prev) => !prev);
        return;
      }
      if (isTyping || e.metaKey || e.ctrlKey || e.altKey) return;

      const k = e.key.toLowerCase();
      if (k === "j") {
        e.preventDefault();
        navigateQueue(1);
      } else if (k === "k") {
        e.preventDefault();
        navigateQueue(-1);
      } else if (k === "a") {
        e.preventDefault();
        handleApproveAndAdvance();
      } else if (k === "e") {
        e.preventDefault();
        setEditingTranscript(true);
        setTimeout(() => transcriptRef.current?.focus(), 0);
      } else if (k === "r") {
        e.preventDefault();
        handleRegrade();
      } else if (e.key === "[") {
        e.preventDefault();
        setActivePageNo((p) => Math.max(1, p - 1));
      } else if (e.key === "]") {
        e.preventDefault();
        const maxPage = activeStudent?.pages.length ?? 1;
        setActivePageNo((p) => Math.min(maxPage, p + 1));
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeStudent, handleApproveAndAdvance, handleRegrade, navigateQueue]);

  // Switch student prev/next
  const studentIdx = React.useMemo(() => {
    if (!data || !activeStudent) return -1;
    return data.students.findIndex((s) => s.id === activeStudent.id);
  }, [data, activeStudent]);

  function switchStudent(delta: -1 | 1) {
    if (!data || studentIdx === -1) return;
    const targetStudent =
      data.students[(studentIdx + delta + data.students.length) % data.students.length];
    if (!targetStudent) return;
    const firstAns = data.items.find((i) => i.student_id === targetStudent.id);
    if (firstAns) selectItem(firstAns, "all");
  }

  return (
    <div className="flex flex-col">
      {/* Narrow screen notice (PRD §7.6) */}
      <div className="m-4 rounded-sm border border-hairline bg-surface p-6 lg:hidden">
        <h1 className="font-serif text-[20px] font-medium text-ink">
          Review requires a wider screen
        </h1>
        <p className="mt-1 text-[14px] text-ink-muted">
          Open Parakh on a laptop or desktop display (at least 1100 px wide) to review handwritten scans side by side with transcripts and rubrics.
        </p>
      </div>

      {/* Desktop split-pane workspace */}
      <div className="hidden lg:flex lg:h-[calc(100vh-88px)] lg:flex-col">
        {/* Review Header */}
        <div className="flex h-12 shrink-0 items-center justify-between border-b border-hairline bg-surface px-5">
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="Previous student"
                onClick={() => switchStudent(-1)}
                disabled={!data || data.students.length < 2}
                className="inline-flex h-7 w-7 items-center justify-center rounded-[2px] border border-hairline text-ink hover:border-ink disabled:opacity-35"
              >
                <CaretLeft size={14} />
              </button>
              <span className="min-w-[160px] px-2 text-center text-[13px] font-medium text-ink">
                {activeStudent ? (
                  <>
                    {activeStudent.name}{" "}
                    <span className="font-mono text-[12px] font-normal text-ink-muted">
                      ({activeStudent.roll_no})
                    </span>
                  </>
                ) : (
                  "No student selected"
                )}
              </span>
              <button
                type="button"
                aria-label="Next student"
                onClick={() => switchStudent(1)}
                disabled={!data || data.students.length < 2}
                className="inline-flex h-7 w-7 items-center justify-center rounded-[2px] border border-hairline text-ink hover:border-ink disabled:opacity-35"
              >
                <CaretRight size={14} />
              </button>
            </div>

            <span className="h-4 w-px bg-hairline" aria-hidden="true" />
            <span className="font-mono text-[12px] text-ink-muted tabular-nums">
              {data
                ? `${data.summary.reviewed_answers} of ${data.summary.total_answers} reviewed`
                : "—"}
            </span>
          </div>

          <div className="flex items-center gap-3">
            {/* Filter segmented control */}
            <div
              role="group"
              aria-label="Filter answers"
              className="inline-flex rounded-[2px] border border-hairline bg-paper p-0.5 text-[12px]"
            >
              {(
                [
                  { id: "flagged", label: "Needs attention" },
                  { id: "all", label: "All" },
                  { id: "approved", label: "Approved" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => changeFilter(tab.id)}
                  className={`rounded-[2px] px-2.5 py-1 font-medium transition-colors ${
                    filter === tab.id
                      ? "bg-surface text-ink shadow-[0_0_0_1px_var(--color-hairline)]"
                      : "text-ink-muted hover:text-ink"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setHelpOpen(true)}
              aria-label="Keyboard shortcuts"
              className="inline-flex h-7 items-center gap-1.5 rounded-[2px] border border-hairline bg-paper px-2 text-[12px] text-ink-muted hover:text-ink"
            >
              <span>Shortcuts</span> <Kbd>?</Kbd>
            </button>
          </div>
        </div>

        {isLoading ? (
          <div className="grid flex-1 grid-cols-12 gap-4 p-4">
            <Skeleton className="col-span-7 h-full" />
            <Skeleton className="col-span-5 h-full" />
          </div>
        ) : error ? (
          <div className="p-6">
            <ErrorBanner
              title="Could not load review queue"
              message={error.message}
              onRetry={() => refetch()}
            />
          </div>
        ) : !data || !activeItem || !activeQuestion || !activeStudent ? (
          <div className="p-6">
            <EmptyState
              title="Nothing to review yet"
              description="Upload answer-sheet scans and process them from the Sheets tab to begin reviewing."
            />
          </div>
        ) : (
          <main className="grid min-h-0 flex-1 grid-cols-12">
            {/* Left pane (~58%): Scan viewer */}
            <div className="col-span-7 min-h-0 border-r border-hairline p-3">
              <ScanViewer
                pages={activeStudent.pages}
                activePageNo={activePageNo}
                onPageChange={setActivePageNo}
                studentName={activeStudent.name}
              />
            </div>

            {/* Right pane (~42%): Question rail, transcript, marks, rubric + pinned footer */}
            <div className="col-span-5 flex min-h-0 flex-col bg-paper">
              {/* Question rail */}
              <div className="flex shrink-0 flex-wrap items-center gap-1.5 border-b border-hairline bg-surface px-4 py-2">
                {studentRailItems.map((item) => {
                  const selected = item.id === activeItem.id;
                  const dotColor =
                    item.review_status === "approved"
                      ? "bg-approved"
                      : item.flags.length > 0
                        ? "bg-red-pen"
                        : "bg-ink-muted";
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => selectItem(item)}
                      className={`inline-flex h-7 items-center gap-1.5 rounded-[2px] border px-2.5 font-mono text-[12px] tabular-nums transition-colors ${
                        selected
                          ? "border-ink bg-paper font-semibold text-ink"
                          : "border-hairline bg-surface text-ink-muted hover:text-ink"
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={`h-1.5 w-1.5 rounded-full ${dotColor}`}
                      />
                      Q{item.question_number}
                    </button>
                  );
                })}
              </div>

              <div className="flex-1 overflow-y-auto">
              <div className="flex flex-col gap-4 p-5">
                {/* Question heading + Marks */}
                <div className="flex items-start justify-between gap-4 border-b border-hairline pb-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
                        Q{activeQuestion.number} · {activeQuestion.topic}
                      </span>
                      {activeItem.review_status === "approved" ? (
                        <span className="inline-flex items-center gap-1 rounded-[2px] border border-approved/30 bg-surface px-1.5 py-0.5 text-[11px] font-medium text-approved">
                          <Check size={11} weight="bold" /> Approved
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-1 text-[14px] font-medium leading-snug text-ink">
                      {activeQuestion.prompt}
                    </p>
                  </div>
                  <MarginMark
                    marks={
                      activeItem.marks_final ?? activeItem.marks_ai
                    }
                    maxMarks={activeQuestion.max_marks}
                    size="md"
                  />
                </div>

                {/* Flags (skip redundant 'similar' pill when dedicated compare banner renders below) */}
                {activeItem.flags.filter((f) => f !== "similar").length > 0 ? (
                  <div className="flex flex-col gap-1.5">
                    {activeItem.flags
                      .filter((f) => f !== "similar")
                      .map((flag) => (
                        <div key={flag}>
                          <FlagBadge flag={flag} showReason />
                        </div>
                      ))}
                  </div>
                ) : null}

                {/* Similarity banner */}
                {activeItem.similar_peers.length > 0 ? (
                  <div className="flex items-center justify-between gap-3 rounded-sm border border-red-pen/35 bg-warn px-3 py-2 text-[13px]">
                    <div className="flex items-center gap-2 text-ink">
                      <Copy size={15} className="shrink-0 text-red-pen" />
                      <span>
                        Similar to{" "}
                        <strong>{activeItem.similar_peers[0]?.student_name}</strong>{" "}
                        <span className="font-mono text-red-pen tabular-nums">
                          ({Math.round((activeItem.similar_peers[0]?.similarity ?? 0) * 100)}%)
                        </span>
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setCompareOpen(true)}
                      className="rounded-sm border border-red-pen px-2.5 py-1 text-[12px] font-medium text-red-pen hover:bg-red-pen hover:text-surface"
                    >
                      Compare
                    </button>
                  </div>
                ) : null}

                {/* Transcript */}
                <div className="rounded-sm border border-hairline bg-surface p-3.5">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-[12px] font-semibold uppercase tracking-wide text-ink-muted">
                      Transcript
                      {activeItem.transcript_edited ? (
                        <span className="ml-2 font-mono text-[10px] font-normal lowercase text-red-pen">
                          edited
                        </span>
                      ) : null}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingTranscript((prev) => !prev);
                        setTimeout(() => transcriptRef.current?.focus(), 0);
                      }}
                      className="inline-flex items-center gap-1 text-[12px] font-medium text-ink-muted hover:text-ink"
                    >
                      <PencilSimple size={12} />
                      {editingTranscript ? "Done" : "Edit"}
                      <Kbd>E</Kbd>
                    </button>
                  </div>

                  {editingTranscript ? (
                    <textarea
                      ref={transcriptRef}
                      rows={5}
                      value={draftTranscript}
                      onChange={(e) => setDraftTranscript(e.target.value)}
                      onBlur={handleSaveTranscript}
                      className="w-full rounded-sm border border-hairline bg-paper p-2.5 text-[13px] leading-relaxed text-ink"
                    />
                  ) : activeItem.transcript ? (
                    <p className="whitespace-pre-wrap text-[13px] leading-relaxed text-ink">
                      {renderTranscriptWithIllegible(activeItem.transcript)}
                    </p>
                  ) : (
                    <p className="text-[13px] italic text-ink-muted">
                      No written answer was detected for this question.
                    </p>
                  )}
                </div>

                {/* Marks control */}
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-sm border border-hairline bg-surface px-3.5 py-3">
                  <div className="flex items-center gap-4">
                    <div>
                      <span className="block text-[11px] uppercase tracking-wide text-ink-muted">
                        AI mark
                      </span>
                      <span className="font-mono text-[15px] font-medium text-ink tabular-nums">
                        {activeItem.marks_ai ?? "—"} / {activeQuestion.max_marks}
                      </span>
                    </div>
                    <span className="h-7 w-px bg-hairline" aria-hidden="true" />
                    <div>
                      <span className="block text-[11px] uppercase tracking-wide text-ink-muted">
                        Final mark
                      </span>
                      <div className="mt-0.5 flex items-center gap-1.5">
                        <button
                          type="button"
                          aria-label="Decrease mark by 0.5"
                          onClick={() => handleAdjustMark(-0.5)}
                          className="inline-flex h-6 w-6 items-center justify-center rounded-[2px] border border-hairline bg-paper text-ink hover:border-ink"
                        >
                          <Minus size={12} />
                        </button>
                        <span className="min-w-[38px] text-center font-mono text-[15px] font-semibold text-red-pen tabular-nums">
                          {effectiveMarks(activeItem)}
                        </span>
                        <button
                          type="button"
                          aria-label="Increase mark by 0.5"
                          onClick={() => handleAdjustMark(0.5)}
                          className="inline-flex h-6 w-6 items-center justify-center rounded-[2px] border border-hairline bg-paper text-ink hover:border-ink"
                        >
                          <Plus size={12} />
                        </button>
                      </div>
                    </div>
                  </div>
                  <div className="text-right">
                    <span className="mb-1 block text-[11px] uppercase tracking-wide text-ink-muted">
                      Confidence
                    </span>
                    <ConfidenceMeter confidence={activeItem.confidence} />
                  </div>
                </div>

                {/* Rubric checklist with red ticks, crosses, and Rubric Ripple calibration */}
                <div className="rounded-sm border border-hairline bg-surface p-3.5">
                  <div className="mb-2.5 flex items-center justify-between">
                    <span className="text-[12px] font-semibold uppercase tracking-wide text-ink-muted">
                      Rubric evidence
                    </span>
                    <span className="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-wide text-red-pen">
                      <Waves size={12} /> Ripple sync enabled
                    </span>
                  </div>
                  <ul className="flex flex-col gap-2.5">
                    {activeQuestion.rubric.map((pt) => {
                      const score = activeItem.grade?.rubric_scores.find(
                        (s) => s.rubric_id === pt.id,
                      );
                      const awarded = score ? clamp(score.awarded, 0, pt.marks) : 0;
                      const full = awarded >= pt.marks;
                      return (
                        <li
                          key={pt.id}
                          className="flex items-start gap-2.5 border-b border-hairline/70 pb-2 text-[13px] last:border-b-0 last:pb-0"
                        >
                          <span
                            aria-label={full ? "Covered" : "Missed or partial"}
                            className="mt-0.5 shrink-0 font-bold text-red-pen"
                          >
                            {full ? (
                              <Check size={15} weight="bold" />
                            ) : (
                              <X size={15} weight="bold" />
                            )}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-baseline justify-between gap-2">
                              <span className="text-ink">{pt.text}</span>
                              <div className="flex shrink-0 items-center gap-2">
                                <span className="font-mono text-[12px] text-ink-muted tabular-nums">
                                  {awarded}/{pt.marks}
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setRippleTarget({
                                      rubricId: pt.id,
                                      rubricText: pt.text,
                                      rubricMaxMarks: pt.marks,
                                      initialAwarded: awarded,
                                    })
                                  }
                                  title="Calibrate this criterion across all similar scripts"
                                  className="inline-flex items-center gap-1 rounded-[2px] border border-hairline bg-paper px-1.5 py-0.5 text-[10px] font-medium text-ink-muted transition-colors hover:border-red-pen hover:text-red-pen"
                                >
                                  <Waves size={10} /> Ripple
                                </button>
                              </div>
                            </div>
                            {score?.evidence ? (
                              <blockquote className="mt-1 border-l-2 border-hairline pl-2 text-[12px] italic text-ink-muted">
                                “{score.evidence}”
                              </blockquote>
                            ) : (
                              <span className="mt-0.5 block text-[11px] text-ink-muted">
                                No supporting evidence quoted.
                              </span>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ul>

                  {activeItem.grade?.reasoning ? (
                    <p className="mt-3 border-t border-hairline pt-2.5 text-[13px] leading-relaxed text-ink">
                      {activeItem.grade.reasoning}
                    </p>
                  ) : null}
                </div>
              </div>
              </div>

              {/* Pinned action bar */}
              <div className="flex shrink-0 items-center justify-between gap-3 border-t border-hairline bg-surface px-5 py-3">
                  <button
                    type="button"
                    onClick={handleRegrade}
                    disabled={regrading}
                    className="inline-flex h-9 items-center gap-2 rounded-sm border border-hairline bg-paper px-3.5 text-[13px] font-medium text-ink transition-colors hover:border-ink disabled:opacity-50"
                  >
                    <ArrowClockwise
                      size={14}
                      className={regrading ? "animate-spin" : ""}
                    />
                    {regrading ? "Re-grading…" : "Re-grade"}
                    <Kbd>R</Kbd>
                  </button>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => navigateQueue(-1)}
                      aria-label="Previous answer"
                      className="inline-flex h-9 items-center gap-1 rounded-sm border border-hairline bg-paper px-2.5 text-[12px] text-ink-muted hover:text-ink"
                    >
                      <Kbd>K</Kbd>
                    </button>
                    <button
                      type="button"
                      onClick={() => navigateQueue(1)}
                      aria-label="Next answer"
                      className="inline-flex h-9 items-center gap-1 rounded-sm border border-hairline bg-paper px-2.5 text-[12px] text-ink-muted hover:text-ink"
                    >
                      <Kbd>J</Kbd>
                    </button>
                    <button
                      type="button"
                      onClick={handleApproveAndAdvance}
                      className="inline-flex h-9 items-center gap-2 rounded-sm bg-ink px-4 text-[13px] font-medium text-surface transition-colors hover:bg-approved"
                    >
                      <Check size={14} weight="bold" /> Approve
                      <Kbd>A</Kbd>
                    </button>
                  </div>
              </div>
            </div>
          </main>
        )}
      </div>

      {/* Similarity compare dialog */}
      <CompareDialog
        open={compareOpen}
        onOpenChange={setCompareOpen}
        questionNumber={activeQuestion?.number ?? 1}
        studentName={activeStudent?.name ?? ""}
        studentTranscript={activeItem?.transcript ?? ""}
        peer={activeItem?.similar_peers[0] ?? null}
      />

      {/* Rubric Ripple calibration dialog (USP) */}
      {rippleTarget && activeItem && activeQuestion && activeStudent ? (
        <RubricRippleDialog
          open={true}
          onOpenChange={(open) => {
            if (!open) setRippleTarget(null);
          }}
          examId={examId}
          questionId={activeQuestion.id}
          questionNumber={activeQuestion.number}
          rubricId={rippleTarget.rubricId}
          rubricText={rippleTarget.rubricText}
          rubricMaxMarks={rippleTarget.rubricMaxMarks}
          sourceAnswerId={activeItem.id}
          sourceStudentName={activeStudent.name}
          initialAwarded={rippleTarget.initialAwarded}
        />
      ) : null}

      {/* Keyboard shortcuts modal */}
      <Dialog.Root open={helpOpen} onOpenChange={setHelpOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-40 bg-ink/30" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-[min(420px,92vw)] -translate-x-1/2 -translate-y-1/2 rounded-sm border border-hairline bg-surface p-5 shadow-dialog">
            <div className="mb-3 flex items-center justify-between border-b border-hairline pb-2">
              <Dialog.Title className="font-serif text-[20px] font-medium text-ink">
                Keyboard shortcuts
              </Dialog.Title>
              <Dialog.Close aria-label="Close shortcuts" className="text-ink-muted hover:text-ink">
                <X size={16} />
              </Dialog.Close>
            </div>
            <ul className="flex flex-col gap-2 text-[13px]">
              {[
                ["J / K", "Next / previous answer in queue"],
                ["A", "Approve answer and advance"],
                ["E", "Edit transcript"],
                ["R", "Re-grade current transcript"],
                ["[ / ]", "Previous / next scan page"],
                ["?", "Toggle this help overlay"],
              ].map(([key, label]) => (
                <li key={key} className="flex items-center justify-between">
                  <span className="text-ink-muted">{label}</span>
                  <Kbd>{key}</Kbd>
                </li>
              ))}
            </ul>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}

export default function ReviewPage() {
  return (
    <React.Suspense
      fallback={
        <div className="grid h-[calc(100vh-88px)] grid-cols-12 gap-4 p-4">
          <Skeleton className="col-span-7 h-full" />
          <Skeleton className="col-span-5 h-full" />
        </div>
      }
    >
      <ReviewWorkspace />
    </React.Suspense>
  );
}
