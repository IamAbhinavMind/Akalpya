"use client";

import * as React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowRight,
  ArrowClockwise,
  Play,
  Trash,
  UploadSimple,
  UserPlus,
} from "@phosphor-icons/react";
import { useToast } from "@/components/providers";
import { BulkPacketSplitter } from "@/components/sheets/BulkPacketSplitter";
import {
  EmptyState,
  ErrorBanner,
  Skeleton,
  StatusChip,
} from "@/components/ui/primitives";
import type { ReviewPayload, StudentStatusPayload, StudentWithPages } from "@/lib/contracts";
import {
  normalizeFiles,
  rotatePage90,
  type NormalizedPage,
} from "@/lib/client/normalize";
import { uploadNormalizedPages } from "@/lib/client/upload";

function StudentUploadCard({
  student,
  examId,
  onProcess,
  isProcessing,
}: {
  student: StudentWithPages;
  examId: string;
  onProcess: (studentId: string, force?: boolean) => Promise<void>;
  isProcessing: boolean;
}) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  const [stagedPages, setStagedPages] = React.useState<NormalizedPage[]>([]);
  const [prepMessage, setPrepMessage] = React.useState<string | null>(null);
  const [uploading, setUploading] = React.useState(false);

  const shouldPoll =
    student.status === "queued" ||
    student.status === "transcribing" ||
    student.status === "grading" ||
    isProcessing;

  const { data: liveStatus } = useQuery<StudentStatusPayload>({
    queryKey: ["student-status", student.id],
    queryFn: async () => {
      const res = await fetch(`/api/students/${student.id}/status`);
      if (!res.ok) throw new Error("Status unavailable");
      return res.json();
    },
    enabled: shouldPoll,
    refetchInterval: shouldPoll ? 2000 : false,
  });

  const displayStatus = liveStatus?.status ?? student.status;
  const displayFlagged = liveStatus?.progress.flagged_count ?? student.flagged_count;

  async function handleFiles(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    try {
      setPrepMessage("Normalizing pages…");
      const pages = await normalizeFiles(
        Array.from(fileList),
        stagedPages.length,
        (msg) => setPrepMessage(msg),
      );
      setStagedPages((prev) => [...prev, ...pages]);
    } catch (err) {
      toast.push(err instanceof Error ? err.message : "Could not process file.", "error");
    } finally {
      setPrepMessage(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  async function handleRotate(id: string) {
    const idx = stagedPages.findIndex((p) => p.id === id);
    const target = stagedPages[idx];
    if (!target) return;
    try {
      const rotated = await rotatePage90(target);
      setStagedPages((prev) => prev.map((p) => (p.id === id ? rotated : p)));
    } catch {
      toast.push("Could not rotate this page.", "error");
    }
  }

  function handleMove(idx: number, delta: -1 | 1) {
    setStagedPages((prev) => {
      const target = idx + delta;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const item = copy[idx];
      const other = copy[target];
      if (!item || !other) return prev;
      copy[idx] = other;
      copy[target] = item;
      return copy;
    });
  }

  function handleRemove(id: string) {
    setStagedPages((prev) => {
      const found = prev.find((p) => p.id === id);
      if (found) URL.revokeObjectURL(found.previewUrl);
      return prev.filter((p) => p.id !== id);
    });
  }

  async function handleUploadStaged() {
    if (stagedPages.length === 0) return;
    setUploading(true);
    try {
      await uploadNormalizedPages(student.id, stagedPages, (done, total) => {
        setPrepMessage(`Uploading page ${done} of ${total}…`);
      });
      stagedPages.forEach((p) => URL.revokeObjectURL(p.previewUrl));
      setStagedPages([]);
      await queryClient.invalidateQueries({ queryKey: ["review", examId] });
      toast.push(`Uploaded scans for ${student.name}.`, "success");
    } catch (err) {
      toast.push(err instanceof Error ? err.message : "Upload failed.", "error");
    } finally {
      setUploading(false);
      setPrepMessage(null);
    }
  }

  return (
    <article className="flex flex-col gap-3 rounded-sm border border-hairline bg-surface p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-[15px] font-semibold text-ink">{student.name}</h3>
          <p className="font-mono text-[12px] text-ink-muted tabular-nums">
            Roll {student.roll_no} · {student.pages.length + stagedPages.length} page
            {student.pages.length + stagedPages.length === 1 ? "" : "s"}
          </p>
        </div>
        <StatusChip status={displayStatus} flaggedCount={displayFlagged} />
      </div>

      {student.error ? (
        <p className="rounded-[2px] border border-red-pen/30 bg-warn px-2.5 py-1.5 text-[12px] text-red-pen">
          {student.error}
        </p>
      ) : null}

      {/* Existing or staged thumbnails */}
      {stagedPages.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {stagedPages.map((p, idx) => (
            <div
              key={p.id}
              className="flex flex-col gap-1 rounded-[2px] border border-hairline bg-well p-1"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={p.previewUrl}
                alt={`Staged page ${idx + 1} for ${student.name}`}
                className="h-24 w-18 object-cover"
              />
              <div className="flex items-center justify-between gap-1 px-0.5 text-ink-muted">
                <span className="font-mono text-[10px]">p.{idx + 1}</span>
                <div className="flex items-center gap-0.5">
                  <button
                    type="button"
                    aria-label="Move page earlier"
                    onClick={() => handleMove(idx, -1)}
                    disabled={idx === 0}
                    className="p-0.5 hover:text-ink disabled:opacity-30"
                  >
                    <ArrowLeft size={12} />
                  </button>
                  <button
                    type="button"
                    aria-label="Move page later"
                    onClick={() => handleMove(idx, 1)}
                    disabled={idx === stagedPages.length - 1}
                    className="p-0.5 hover:text-ink disabled:opacity-30"
                  >
                    <ArrowRight size={12} />
                  </button>
                  <button
                    type="button"
                    aria-label="Rotate page 90 degrees"
                    onClick={() => handleRotate(p.id)}
                    className="p-0.5 hover:text-ink"
                  >
                    <ArrowClockwise size={12} />
                  </button>
                  <button
                    type="button"
                    aria-label="Remove page"
                    onClick={() => handleRemove(p.id)}
                    className="p-0.5 hover:text-red-pen"
                  >
                    <Trash size={12} />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : student.pages.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {student.pages.map((p) => (
            <div
              key={p.id}
              className="flex flex-col items-center gap-1 rounded-[2px] border border-hairline bg-well p-1"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={p.url}
                alt={`Page ${p.page_no} for ${student.name}`}
                className="h-24 w-[72px] bg-surface object-cover"
              />
              <span className="font-mono text-[10px] text-ink-muted">p.{p.page_no}</span>
            </div>
          ))}
        </div>
      ) : null}

      {prepMessage ? (
        <p className="text-[12px] text-ink-muted" aria-live="polite">
          {prepMessage}
        </p>
      ) : null}

      <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-hairline pt-3">
        <div className="flex items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept="image/*,application/pdf"
            capture="environment"
            className="sr-only"
            onChange={(e) => handleFiles(e.target.files)}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading}
            className="inline-flex h-8 items-center gap-1.5 rounded-sm border border-hairline bg-paper px-3 text-[12px] font-medium text-ink hover:border-ink disabled:opacity-50"
          >
            <UploadSimple size={13} />
            {student.pages.length > 0 ? "Replace scans" : "Attach scans"}
          </button>
          {stagedPages.length > 0 ? (
            <button
              type="button"
              onClick={handleUploadStaged}
              disabled={uploading}
              className="h-8 rounded-sm bg-ink px-3 text-[12px] font-medium text-surface hover:bg-red-pen disabled:opacity-50"
            >
              {uploading ? "Uploading…" : `Upload ${stagedPages.length}`}
            </button>
          ) : null}
        </div>

        <div className="flex items-center gap-2">
          {displayStatus === "failed" ? (
            <button
              type="button"
              onClick={() => onProcess(student.id, true)}
              className="inline-flex h-8 items-center gap-1 rounded-sm border border-red-pen px-3 text-[12px] font-medium text-red-pen hover:bg-red-pen hover:text-surface"
            >
              Retry
            </button>
          ) : displayStatus === "uploaded" || displayStatus === "ready" ? (
            <Link
              href={`/exams/${examId}/review?student=${student.id}`}
              className="inline-flex h-8 items-center gap-1 px-2 text-[12px] font-medium text-red-pen hover:underline"
            >
              Review <ArrowRight size={12} />
            </Link>
          ) : null}
        </div>
      </div>
    </article>
  );
}

export default function SheetsPage() {
  const params = useParams<{ examId: string }>();
  const examId = params.examId;
  const toast = useToast();
  const queryClient = useQueryClient();

  const [name, setName] = React.useState("");
  const [rollNo, setRollNo] = React.useState("");
  const [adding, setAdding] = React.useState(false);
  const [processingIds, setProcessingIds] = React.useState<Set<string>>(new Set());
  const [batchProgress, setBatchProgress] = React.useState<{ done: number; total: number } | null>(
    null,
  );

  const { data, isLoading, error, refetch } = useQuery<ReviewPayload>({
    queryKey: ["review", examId],
    queryFn: async () => {
      const res = await fetch(`/api/exams/${examId}/review`);
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error?.message ?? "Could not load sheets.");
      }
      return res.json();
    },
  });

  async function handleAddStudent(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || !rollNo.trim()) return;
    setAdding(true);
    try {
      const res = await fetch("/api/students", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ exam_id: examId, name: name.trim(), roll_no: rollNo.trim() }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error?.message ?? "Could not add student.");
      }
      setName("");
      setRollNo("");
      await queryClient.invalidateQueries({ queryKey: ["review", examId] });
      toast.push("Student added. Attach their answer-sheet photos or PDF.", "success");
    } catch (err) {
      toast.push(err instanceof Error ? err.message : "Could not add student.", "error");
    } finally {
      setAdding(false);
    }
  }

  async function processOne(studentId: string, force = false) {
    setProcessingIds((prev) => new Set(prev).add(studentId));
    try {
      const res = await fetch(
        `/api/students/${studentId}/process${force ? "?force=1" : ""}`,
        { method: "POST" },
      );
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error?.message ?? "Processing failed.");
      }
      await queryClient.invalidateQueries({ queryKey: ["review", examId] });
    } catch (err) {
      toast.push(err instanceof Error ? err.message : "Processing failed.", "error");
    } finally {
      setProcessingIds((prev) => {
        const next = new Set(prev);
        next.delete(studentId);
        return next;
      });
    }
  }

  async function handleProcessAll() {
    if (!data) return;
    const eligible = data.students.filter(
      (s) => s.pages.length > 0 && (s.status === "uploaded" || s.status === "failed"),
    );
    if (eligible.length === 0) {
      toast.push("No uploaded sheets are waiting to be processed.", "default");
      return;
    }

    setBatchProgress({ done: 0, total: eligible.length });
    const queue = [...eligible];
    let done = 0;

    async function worker() {
      while (queue.length > 0) {
        const next = queue.shift();
        if (!next) continue;
        await processOne(next.id, next.status === "failed");
        done += 1;
        setBatchProgress({ done, total: eligible.length });
      }
    }

    await Promise.all(
      Array.from({ length: Math.min(3, eligible.length) }, () => worker()),
    );
    setBatchProgress(null);
    await queryClient.invalidateQueries({ queryKey: ["review", examId] });
    toast.push("All queued sheets finished processing.", "success");
  }

  const readyToProcessCount =
    data?.students.filter(
      (s) => s.pages.length > 0 && (s.status === "uploaded" || s.status === "failed"),
    ).length ?? 0;

  return (
    <main className="mx-auto max-w-[1440px] px-6 py-6">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4 border-b border-hairline pb-4">
        <div>
          <h1 className="font-serif text-[28px] font-medium leading-tight text-ink">
            Answer sheets
          </h1>
          <p className="mt-1 text-[14px] text-ink-muted">
            Attach photos (JPG, PNG, HEIC) or PDFs per student. Pages are normalized in your browser before upload.
          </p>
        </div>

        <button
          type="button"
          onClick={handleProcessAll}
          disabled={readyToProcessCount === 0 || batchProgress !== null}
          className="inline-flex h-9 items-center gap-2 rounded-sm bg-ink px-4 text-[13px] font-medium text-surface transition-colors hover:bg-red-pen disabled:cursor-not-allowed disabled:opacity-45"
        >
          <Play size={14} weight="fill" />
          {batchProgress
            ? `Processing ${batchProgress.done} of ${batchProgress.total}…`
            : `Process all${readyToProcessCount > 0 ? ` (${readyToProcessCount})` : ""}`}
        </button>
      </div>

      {/* Bulk Packet Auto-Splitter (multi-student PDF → individual scripts) */}
      <BulkPacketSplitter examId={examId} />

      {/* Add student bar */}
      <form
        onSubmit={handleAddStudent}
        className="mb-6 flex flex-wrap items-end gap-3 rounded-sm border border-hairline bg-surface p-4"
      >
        <label className="flex min-w-[200px] flex-1 flex-col gap-1">
          <span className="text-[12px] font-medium text-ink-muted">Student name</span>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Aarav Mishra"
            required
            className="h-9 rounded-sm border border-hairline bg-paper px-3 text-[14px] text-ink"
          />
        </label>
        <label className="flex w-44 flex-col gap-1">
          <span className="text-[12px] font-medium text-ink-muted">Roll number</span>
          <input
            value={rollNo}
            onChange={(e) => setRollNo(e.target.value)}
            placeholder="e.g. 24CS07"
            required
            className="h-9 rounded-sm border border-hairline bg-paper px-3 font-mono text-[14px] text-ink"
          />
        </label>
        <button
          type="submit"
          disabled={adding}
          className="inline-flex h-9 items-center gap-1.5 rounded-sm border border-ink bg-paper px-4 text-[13px] font-medium text-ink transition-colors hover:bg-ink hover:text-surface disabled:opacity-50"
        >
          <UserPlus size={15} />
          {adding ? "Adding…" : "Add student"}
        </button>
      </form>

      {isLoading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          <Skeleton className="h-44 w-full" />
          <Skeleton className="h-44 w-full" />
          <Skeleton className="h-44 w-full" />
        </div>
      ) : error ? (
        <ErrorBanner
          title="Could not load student sheets"
          message={error.message}
          onRetry={() => refetch()}
        />
      ) : !data || data.students.length === 0 ? (
        <EmptyState
          title="No students added yet"
          description="Add each student above with their roll number, then attach photos or a PDF of their answer sheet."
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {data.students.map((student) => (
            <StudentUploadCard
              key={student.id}
              student={student}
              examId={examId}
              onProcess={processOne}
              isProcessing={processingIds.has(student.id)}
            />
          ))}
        </div>
      )}
    </main>
  );
}
