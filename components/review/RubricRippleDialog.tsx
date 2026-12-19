"use client";

import * as React from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { useQueryClient } from "@tanstack/react-query";
import { Check, Waves, X } from "@phosphor-icons/react";
import { useToast } from "@/components/providers";
import type { CalibrationPreviewResponse } from "@/lib/contracts";
import { Skeleton } from "@/components/ui/primitives";

export function RubricRippleDialog({
  open,
  onOpenChange,
  examId,
  questionId,
  questionNumber,
  rubricId,
  rubricText,
  rubricMaxMarks,
  sourceAnswerId,
  sourceStudentName,
  initialAwarded,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  examId: string;
  questionId: string;
  questionNumber: number;
  rubricId: string;
  rubricText: string;
  rubricMaxMarks: number;
  sourceAnswerId: string;
  sourceStudentName: string;
  initialAwarded: number;
}) {
  const toast = useToast();
  const queryClient = useQueryClient();

  const [newAwarded, setNewAwarded] = React.useState(initialAwarded);
  const [note, setNote] = React.useState("");
  const [preview, setPreview] = React.useState<CalibrationPreviewResponse | null>(null);
  const [selectedIds, setSelectedIds] = React.useState<Set<string>>(new Set());
  const [loading, setLoading] = React.useState(false);
  const [applying, setApplying] = React.useState(false);

  const stepOptions = React.useMemo(() => {
    const out: number[] = [];
    for (let v = 0; v <= rubricMaxMarks + 0.001; v += 0.5) {
      out.push(Math.round(v * 2) / 2);
    }
    return out;
  }, [rubricMaxMarks]);

  React.useEffect(() => {
    if (!open) return;
    setNewAwarded(initialAwarded);
    setNote("");
  }, [open, initialAwarded, rubricId, sourceAnswerId]);

  React.useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);

    fetch(`/api/exams/${examId}/calibration/preview`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        question_id: questionId,
        rubric_id: rubricId,
        source_answer_id: sourceAnswerId,
        new_awarded: newAwarded,
      }),
    })
      .then(async (res) => {
        if (!res.ok) throw new Error("Preview failed");
        return res.json() as Promise<CalibrationPreviewResponse>;
      })
      .then((data) => {
        if (cancelled) return;
        setPreview(data);
        setSelectedIds(
          new Set(data.candidates.filter((c) => c.recommended).map((c) => c.answer_id)),
        );
      })
      .catch(() => {
        if (!cancelled) setPreview(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, examId, questionId, rubricId, sourceAnswerId, newAwarded]);

  function toggleId(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function handleApply() {
    setApplying(true);
    try {
      const res = await fetch(`/api/exams/${examId}/calibration/apply`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question_id: questionId,
          rubric_id: rubricId,
          source_answer_id: sourceAnswerId,
          new_awarded: newAwarded,
          target_answer_ids: Array.from(selectedIds),
          note: note.trim(),
        }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error?.message ?? "Could not apply calibration.");
      }
      const result = (await res.json()) as { updated_count: number };
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["review", examId] }),
        queryClient.invalidateQueries({ queryKey: ["insights", examId] }),
        queryClient.invalidateQueries({ queryKey: ["calibration", examId] }),
      ]);
      toast.push(
        `Rubric Ripple applied across ${result.updated_count} script${result.updated_count === 1 ? "" : "s"}.`,
        "success",
      );
      onOpenChange(false);
    } catch (err) {
      toast.push(err instanceof Error ? err.message : "Apply failed.", "error");
    } finally {
      setApplying(false);
    }
  }

  const totalAffected = 1 + selectedIds.size;

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-ink/30" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 flex max-h-[88vh] w-[min(760px,92vw)] -translate-x-1/2 -translate-y-1/2 flex-col rounded-sm border border-hairline bg-surface shadow-dialog focus:outline-none">
          <div className="flex items-start justify-between gap-4 border-b border-hairline px-6 py-4">
            <div>
              <div className="flex items-center gap-2 text-red-pen">
                <Waves size={16} weight="bold" />
                <span className="font-mono text-[11px] font-semibold uppercase tracking-wider">
                  Rubric Ripple · Live Calibration
                </span>
              </div>
              <Dialog.Title className="mt-1 font-serif text-[22px] font-medium text-ink">
                Sync your standard for Q{questionNumber}
              </Dialog.Title>
              <Dialog.Description className="mt-0.5 text-[13px] text-ink-muted">
                {rubricText}{" "}
                <span className="font-mono text-ink tabular-nums">(max {rubricMaxMarks})</span>
              </Dialog.Description>
            </div>
            <Dialog.Close
              aria-label="Close Rubric Ripple"
              className="rounded-sm p-1 text-ink-muted hover:text-ink"
            >
              <X size={18} />
            </Dialog.Close>
          </div>

          <div className="flex-1 overflow-y-auto px-6 py-4">
            {/* Step award selector */}
            <div className="rounded-sm border border-hairline bg-paper p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <span className="block text-[12px] font-semibold text-ink">
                    New award for this rubric point
                  </span>
                  <span className="text-[12px] text-ink-muted">
                    Source script: {sourceStudentName} (was {initialAwarded}/{rubricMaxMarks})
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {stepOptions.map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setNewAwarded(val)}
                      className={`h-8 min-w-[40px] rounded-[2px] border px-2 font-mono text-[13px] tabular-nums transition-colors ${
                        Math.abs(newAwarded - val) < 0.001
                          ? "border-red-pen bg-red-pen font-semibold text-surface"
                          : "border-hairline bg-surface text-ink hover:border-ink"
                      }`}
                    >
                      {val}
                    </button>
                  ))}
                </div>
              </div>

              <label className="mt-3 block">
                <span className="text-[12px] font-medium text-ink-muted">
                  Calibration rule note (logged for audit &amp; student transparency)
                </span>
                <input
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="e.g. Award full credit for 'dilute to concentrated' wording"
                  className="mt-1 h-9 w-full rounded-sm border border-hairline bg-surface px-3 text-[13px] text-ink"
                />
              </label>
            </div>

            {/* Candidate scripts */}
            <div className="mt-4">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[12px] font-semibold uppercase tracking-wide text-ink-muted">
                  Other scripts affected on Q{questionNumber}
                </span>
                {preview && preview.candidates.length > 0 ? (
                  <button
                    type="button"
                    onClick={() => {
                      if (selectedIds.size === preview.candidates.length) {
                        setSelectedIds(new Set());
                      } else {
                        setSelectedIds(new Set(preview.candidates.map((c) => c.answer_id)));
                      }
                    }}
                    className="text-[12px] font-medium text-red-pen hover:underline"
                  >
                    {selectedIds.size === preview.candidates.length
                      ? "Clear all"
                      : "Select all"}
                  </button>
                ) : null}
              </div>

              {loading ? (
                <div className="flex flex-col gap-2">
                  <Skeleton className="h-14" />
                  <Skeleton className="h-14" />
                </div>
              ) : !preview || preview.candidates.length === 0 ? (
                <p className="rounded-sm border border-hairline bg-paper px-4 py-5 text-[13px] text-ink-muted">
                  Every other attempted script on Q{questionNumber} already has {newAwarded}/{rubricMaxMarks} for this criterion. Clicking Apply will update {sourceStudentName} and record this rule in the audit log.
                </p>
              ) : (
                <ul className="flex flex-col gap-2">
                  {preview.candidates.map((c) => {
                    const checked = selectedIds.has(c.answer_id);
                    return (
                      <li key={c.answer_id}>
                        <label
                          className={`flex cursor-pointer items-start gap-3 rounded-sm border p-3 transition-colors ${
                            checked
                              ? "border-ink bg-paper"
                              : "border-hairline bg-surface hover:border-ink/40"
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleId(c.answer_id)}
                            className="mt-1 accent-[#b3261e]"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <span className="text-[13px] font-semibold text-ink">
                                  {c.student_name}
                                </span>
                                <span className="font-mono text-[11px] text-ink-muted tabular-nums">
                                  {c.roll_no}
                                </span>
                                <span className="font-mono text-[11px] text-ink-muted tabular-nums">
                                  {Math.round(c.similarity * 100)}% similar
                                </span>
                                {c.review_status === "approved" ? (
                                  <span className="rounded-[2px] border border-approved/30 px-1.5 py-0.5 text-[10px] font-medium text-approved">
                                    already approved
                                  </span>
                                ) : null}
                              </div>
                              <div className="font-mono text-[12px] tabular-nums">
                                <span className="text-ink-muted">
                                  {c.current_total} →{" "}
                                </span>
                                <span className="font-semibold text-red-pen">
                                  {c.proposed_total}
                                </span>{" "}
                                <span className={c.delta >= 0 ? "text-approved" : "text-red-pen"}>
                                  ({c.delta >= 0 ? `+${c.delta}` : c.delta})
                                </span>
                              </div>
                            </div>
                            <p className="mt-1 line-clamp-2 text-[12px] text-ink-muted">
                              “{c.transcript_excerpt}”
                            </p>
                          </div>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>

          <div className="flex items-center justify-between border-t border-hairline bg-paper px-6 py-3.5">
            <span className="font-mono text-[12px] text-ink-muted tabular-nums">
              {totalAffected} script{totalAffected === 1 ? "" : "s"} will be recalibrated
            </span>
            <div className="flex items-center gap-2.5">
              <Dialog.Close className="h-9 rounded-sm border border-hairline bg-surface px-4 text-[13px] font-medium text-ink hover:border-ink">
                Cancel
              </Dialog.Close>
              <button
                type="button"
                onClick={handleApply}
                disabled={applying}
                className="inline-flex h-9 items-center gap-1.5 rounded-sm bg-ink px-4 text-[13px] font-medium text-surface transition-colors hover:bg-red-pen disabled:opacity-50"
              >
                <Check size={14} weight="bold" />
                {applying
                  ? "Applying…"
                  : `Apply to ${totalAffected} script${totalAffected === 1 ? "" : "s"}`}
              </button>
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
