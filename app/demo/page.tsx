"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  ArrowClockwise,
  Check,
  CircleNotch,
  Lightbulb,
  PencilSimple,
  Printer,
  Trash,
  UploadSimple,
  WarningCircle,
  Waves,
  X,
} from "@phosphor-icons/react";
import { useToast } from "@/components/providers";
import {
  ConfidenceMeter,
  ErrorBanner,
  MarginMark,
} from "@/components/ui/primitives";
import {
  isPdfFile,
  normalizeFiles,
  openPdfStream,
  rotatePage90,
  type NormalizedPage,
} from "@/lib/client/normalize";
import type { InstantAnalyzeResponse } from "@/lib/contracts";

const MAX_DEMO_PAGES = 1000;
const ANALYZE_BATCH_SIZE = 2; // Keeps every HTTP request well under Vercel's 4.5 MB body limit

async function blobToCompressedBase64(blob: Blob): Promise<{
  mimeType: string;
  dataBase64: string;
}> {
  const bitmap = await createImageBitmap(blob);
  const maxDim = 1400;
  const longest = Math.max(bitmap.width, bitmap.height);
  const scale = longest > maxDim ? maxDim / longest : 1;
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));

  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D context unavailable.");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();

  const dataUrl = canvas.toDataURL("image/jpeg", 0.78);
  const base64 = dataUrl.split(",")[1] ?? "";
  return { mimeType: "image/jpeg", dataBase64: base64 };
}

async function svgUrlToPage(url: string, label: string): Promise<NormalizedPage> {
  const res = await fetch(url);
  const svgText = await res.text();
  const img = new Image();
  const svgBlob = new Blob([svgText], { type: "image/svg+xml;charset=utf-8" });
  const blobUrl = URL.createObjectURL(svgBlob);

  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error(`Could not load sample sheet: ${label}`));
    img.src = blobUrl;
  });

  const canvas = document.createElement("canvas");
  canvas.width = img.naturalWidth || 900;
  canvas.height = img.naturalHeight || 1200;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    URL.revokeObjectURL(blobUrl);
    throw new Error("Canvas context unavailable.");
  }
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  URL.revokeObjectURL(blobUrl);

  const jpegBlob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("Could not render sample page."))),
      "image/jpeg",
      0.85,
    );
  });

  return {
    id: `sample-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    blob: jpegBlob,
    previewUrl: URL.createObjectURL(jpegBlob),
    width: canvas.width,
    height: canvas.height,
    rotation: 0,
    sourceName: label,
  };
}

function renderTranscript(text: string) {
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

const PROGRESS_STAGES = [
  "Optimizing portrait page images for vision analysis",
  "Reading handwriting verbatim (marking unclear words [illegible])",
  "Building ideal model answer & criterion rubric",
  "Scoring evidence quotes & calculating marks deterministically",
];

export default function LiveDemoPage() {
  const toast = useToast();
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  const [pages, setPages] = React.useState<NormalizedPage[]>([]);
  const [prepMessage, setPrepMessage] = React.useState<string | null>(null);
  const [dragActive, setDragActive] = React.useState(false);

  const [subject, setSubject] = React.useState("");
  const [maxMarks, setMaxMarks] = React.useState<string>("5");
  const [questionHint, setQuestionHint] = React.useState("");
  const [usePreprocessing, setUsePreprocessing] = React.useState(true);

  const [analyzing, setAnalyzing] = React.useState(false);
  const [stageIdx, setStageIdx] = React.useState(0);
  const [batchProgress, setBatchProgress] = React.useState<{
    donePages: number;
    totalPages: number;
    batchNo: number;
    totalBatches: number;
  } | null>(null);
  const cancelRef = React.useRef(false);
  const [error, setError] = React.useState<string | null>(null);
  const [result, setResult] = React.useState<InstantAnalyzeResponse | null>(null);
  const [activePreviewPage, setActivePreviewPage] = React.useState(0);
  const [zoomed, setZoomed] = React.useState(false);
  const [pendingLargePdf, setPendingLargePdf] = React.useState<{
    file: File;
    numPages: number;
  } | null>(null);

  // Live split-pass edit/re-grade + inline Rubric Ripple calibration state
  const [editingQ, setEditingQ] = React.useState<number | null>(null);
  const [draftTranscript, setDraftTranscript] = React.useState("");
  const [regradingQ, setRegradingQ] = React.useState<number | null>(null);
  const [rippleCount, setRippleCount] = React.useState(0);

  React.useEffect(() => {
    if (!analyzing) {
      setStageIdx(0);
      return;
    }
    const timer = setInterval(() => {
      setStageIdx((prev) => Math.min(PROGRESS_STAGES.length - 1, prev + 1));
    }, 2200);
    return () => clearInterval(timer);
  }, [analyzing]);

  async function ingestFiles(fileList: FileList | File[]) {
    const incoming = Array.from(fileList);
    if (incoming.length === 0) return;

    // For large single PDFs (over 12 pages, up to 1,000+), keep lazy streaming handle
    // so browser RAM stays flat and we stream 2 pages per Vercel request.
    if (incoming.length === 1 && incoming[0] && isPdfFile(incoming[0])) {
      try {
        setError(null);
        setPrepMessage("Inspecting PDF page count…");
        const stream = await openPdfStream(incoming[0]);
        const count = stream.numPages;
        if (count > 12) {
          await stream.destroy();
          pages.forEach((p) => URL.revokeObjectURL(p.previewUrl));
          setPages([]);
          setPendingLargePdf({ file: incoming[0], numPages: count });
          setResult(null);
          toast.push(
            `Ready to stream ${count} pages in automatic batches (${Math.ceil(count / ANALYZE_BATCH_SIZE)} batches).`,
            "success",
          );
          return;
        }
        await stream.destroy();
      } catch (err) {
        toast.push(err instanceof Error ? err.message : "Could not read PDF.", "error");
        setPrepMessage(null);
        return;
      } finally {
        setPrepMessage(null);
        if (fileInputRef.current) fileInputRef.current.value = "";
      }
    }

    try {
      setError(null);
      setPendingLargePdf(null);
      setPrepMessage("Normalizing uploaded pages…");
      const normalized = await normalizeFiles(
        incoming,
        pages.length,
        (msg) => setPrepMessage(msg),
        { applyPreprocessing: usePreprocessing },
      );
      setPages((prev) => [...prev, ...normalized]);
      setResult(null);
      setActivePreviewPage(0);
    } catch (err) {
      toast.push(
        err instanceof Error ? err.message : "Could not process this file.",
        "error",
      );
    } finally {
      setPrepMessage(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  async function loadSample(kind: "neat" | "messy") {
    try {
      setError(null);
      setResult(null);
      pages.forEach((p) => URL.revokeObjectURL(p.previewUrl));
      setPrepMessage("Loading sample handwritten sheet…");
      if (kind === "neat") {
        const p1 = await svgUrlToPage("/demo/ananya-p1.svg", "Ananya Sharma — Page 1");
        const p2 = await svgUrlToPage("/demo/ananya-p2.svg", "Ananya Sharma — Page 2");
        setPages([p1, p2]);
        setSubject("Biology — Class XII");
      } else {
        const p1 = await svgUrlToPage("/demo/vikram-p1.svg", "Vikram Patel — Messy sheet");
        setPages([p1]);
        setSubject("Biology — Class XII");
      }
      setActivePreviewPage(0);
    } catch (err) {
      toast.push(err instanceof Error ? err.message : "Could not load sample.", "error");
    } finally {
      setPrepMessage(null);
    }
  }

  async function handleRotate(id: string) {
    const target = pages.find((p) => p.id === id);
    if (!target) return;
    try {
      const rotated = await rotatePage90(target);
      setPages((prev) => prev.map((p) => (p.id === id ? rotated : p)));
    } catch {
      toast.push("Could not rotate this page.", "error");
    }
  }

  function handleMove(idx: number, delta: -1 | 1) {
    setPages((prev) => {
      const nextIdx = idx + delta;
      if (nextIdx < 0 || nextIdx >= prev.length) return prev;
      const copy = [...prev];
      const a = copy[idx];
      const b = copy[nextIdx];
      if (!a || !b) return prev;
      copy[idx] = b;
      copy[nextIdx] = a;
      return copy;
    });
  }

  function handleRemove(id: string) {
    setPages((prev) => {
      const found = prev.find((p) => p.id === id);
      if (found) URL.revokeObjectURL(found.previewUrl);
      return prev.filter((p) => p.id !== id);
    });
  }

  function handleResetAll() {
    cancelRef.current = true;
    pages.forEach((p) => URL.revokeObjectURL(p.previewUrl));
    setPages([]);
    setPendingLargePdf(null);
    setBatchProgress(null);
    setResult(null);
    setError(null);
    setActivePreviewPage(0);
    setZoomed(false);
    setEditingQ(null);
    setRippleCount(0);
  }

  function recalcResultTotals(
    nextQuestions: InstantAnalyzeResponse["questions"],
  ): InstantAnalyzeResponse | null {
    if (!result) return null;
    const totalAwarded =
      Math.round(nextQuestions.reduce((s, q) => s + q.awarded_marks, 0) * 2) / 2;
    const totalMax =
      Math.round(nextQuestions.reduce((s, q) => s + q.max_marks, 0) * 2) / 2;
    const pct = totalMax > 0 ? Math.round((totalAwarded / totalMax) * 1000) / 10 : 0;
    return {
      ...result,
      questions: nextQuestions,
      total_awarded: totalAwarded,
      total_max: totalMax,
      percentage: pct,
    };
  }

  async function handleDemoRegrade(qNum: number) {
    if (!result) return;
    const target = result.questions.find((q) => q.question_number === qNum);
    if (!target || !draftTranscript.trim()) return;
    setRegradingQ(qNum);
    try {
      const res = await fetch("/api/demo/regrade", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: target,
          edited_transcript: draftTranscript.trim(),
        }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(body?.error?.message ?? "Re-grade failed.");
      const nextQuestions = result.questions.map((q) =>
        q.question_number === qNum ? body.question : q,
      );
      setResult(recalcResultTotals(nextQuestions));
      setEditingQ(null);
      toast.push(
        `Re-graded Q${qNum} via fast text pass (${(body.latency_ms / 1000).toFixed(1)}s).`,
        "success",
      );
    } catch (err) {
      toast.push(err instanceof Error ? err.message : "Re-grade failed.", "error");
    } finally {
      setRegradingQ(null);
    }
  }

  function handleInlineRipple(qNum: number, rubricIdx: number, delta: number) {
    if (!result) return;
    const nextQuestions = result.questions.map((q) => {
      if (q.question_number !== qNum) return q;
      const nextRubric = q.rubric_breakdown.map((r, idx) => {
        if (idx !== rubricIdx) return r;
        const clamped = Math.min(r.max_marks, Math.max(0, Math.round((r.awarded + delta) * 2) / 2));
        return { ...r, awarded: clamped };
      });
      const qAwarded =
        Math.round(nextRubric.reduce((s, r) => s + r.awarded, 0) * 2) / 2;
      return { ...q, rubric_breakdown: nextRubric, awarded_marks: qAwarded };
    });
    setResult(recalcResultTotals(nextQuestions));
    setRippleCount((c) => c + 1);
    toast.push("Rubric Ripple rule recorded — total recalculated in code.", "success");
  }

  async function handleAnalyze() {
    if (pages.length === 0 && !pendingLargePdf) {
      toast.push("Attach a PDF or photo of an answer sheet first.", "error");
      return;
    }

    cancelRef.current = false;
    setAnalyzing(true);
    setError(null);
    setStageIdx(0);

    const parsedMax = Number(maxMarks);
    const maxPerQ =
      Number.isFinite(parsedMax) && parsedMax > 0 ? parsedMax : undefined;

    try {
      let merged: InstantAnalyzeResponse | null = null;
      const startedAt = Date.now();

      const mergeBatch = (batchRes: InstantAnalyzeResponse) => {
        if (!merged) {
          merged = { ...batchRes };
        } else {
          const offset = merged.questions.length;
          const renumbered = batchRes.questions.map((q, idx) => ({
            ...q,
            question_number: offset + idx + 1,
          }));
          const allQs = [...merged.questions, ...renumbered];
          const totalAwarded =
            Math.round(allQs.reduce((s, q) => s + q.awarded_marks, 0) * 2) / 2;
          const totalMax =
            Math.round(allQs.reduce((s, q) => s + q.max_marks, 0) * 2) / 2;
          merged = {
            ...merged,
            questions: allQs,
            total_awarded: totalAwarded,
            total_max: totalMax,
            percentage:
              totalMax > 0 ? Math.round((totalAwarded / totalMax) * 1000) / 10 : 0,
            flags_summary: [...merged.flags_summary, ...batchRes.flags_summary],
            latency_ms: Date.now() - startedAt,
            class_counts: {
              correct: allQs.filter((q) => q.answer_class === "Correct Answer").length,
              partial: allQs.filter((q) => q.answer_class === "Partial Answer").length,
              incorrect: allQs.filter((q) => q.answer_class === "Incorrect Answer").length,
              unanswered: allQs.filter((q) => q.answer_class === "Unanswered").length,
            },
          };
        }
        setResult(merged);
      };

      // Path A: Streaming large PDF (100–1,000+ pages!) 2 pages at a time
      if (pendingLargePdf) {
        const stream = await openPdfStream(pendingLargePdf.file);
        const totalPages = stream.numPages;
        const totalBatches = Math.ceil(totalPages / ANALYZE_BATCH_SIZE);
        try {
          for (let start = 1, batchNo = 1; start <= totalPages; start += ANALYZE_BATCH_SIZE, batchNo += 1) {
            if (cancelRef.current) break;
            const end = Math.min(totalPages, start + ANALYZE_BATCH_SIZE - 1);
            setBatchProgress({ donePages: start - 1, totalPages, batchNo, totalBatches });

            const batchPages = await stream.renderRange(start, end, {
              maxDim: 1280,
              quality: 0.72,
              applyPreprocessing: usePreprocessing,
            });
            const encoded = await Promise.all(
              batchPages.map(async (p, idx) => {
                const { mimeType, dataBase64 } = await blobToCompressedBase64(p.blob);
                URL.revokeObjectURL(p.previewUrl);
                return { mimeType, dataBase64, pageNo: start + idx };
              }),
            );

            const res = await fetch("/api/demo/analyze", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                images: encoded,
                subject: subject.trim() || undefined,
                question_hint: questionHint.trim() || undefined,
                max_marks_per_question: maxPerQ,
                preprocessing_applied: usePreprocessing,
              }),
            });
            const body = await res.json().catch(() => null);
            if (!res.ok) {
              throw new Error(body?.error?.message ?? `Batch ${batchNo} failed.`);
            }
            mergeBatch(body as InstantAnalyzeResponse);
            setBatchProgress({ donePages: end, totalPages, batchNo, totalBatches });
          }
        } finally {
          await stream.destroy();
          setBatchProgress(null);
        }
      } else {
        // Path B: Standard pages (still chunked cleanly so large photo sets never hit 4.5 MB!)
        const totalPages = pages.length;
        const totalBatches = Math.ceil(totalPages / ANALYZE_BATCH_SIZE);
        for (let start = 0, batchNo = 1; start < totalPages; start += ANALYZE_BATCH_SIZE, batchNo += 1) {
          if (cancelRef.current) break;
          const slice = pages.slice(start, start + ANALYZE_BATCH_SIZE);
          setBatchProgress({ donePages: start, totalPages, batchNo, totalBatches });

          const encoded = await Promise.all(
            slice.map(async (p, idx) => {
              const { mimeType, dataBase64 } = await blobToCompressedBase64(p.blob);
              return { mimeType, dataBase64, pageNo: start + idx + 1 };
            }),
          );

          const res = await fetch("/api/demo/analyze", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              images: encoded,
              subject: subject.trim() || undefined,
              question_hint: questionHint.trim() || undefined,
              max_marks_per_question: maxPerQ,
              preprocessing_applied: usePreprocessing,
            }),
          });
          const body = await res.json().catch(() => null);
          if (!res.ok) {
            throw new Error(body?.error?.message ?? "Analysis failed.");
          }
          mergeBatch(body as InstantAnalyzeResponse);
          setBatchProgress({
            donePages: Math.min(totalPages, start + slice.length),
            totalPages,
            batchNo,
            totalBatches,
          });
        }
        setBatchProgress(null);
      }

      setActivePreviewPage(0);
      if (merged) {
        toast.push(
          (merged as InstantAnalyzeResponse).analysis_mode === "gemini_live"
            ? "Live Gemini Vision evaluation complete (IJSREM 2025 framework)."
            : "Evaluation ready using IJSREM 2025 framework (preview mode — add GEMINI_API_KEY for live vision).",
          "success",
        );
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not evaluate the uploaded answer sheet.",
      );
    } finally {
      setAnalyzing(false);
      setBatchProgress(null);
    }
  }

  return (
    <div className="min-h-screen bg-paper text-ink">
      {/* Minimal editorial header */}
      <header className="no-print sticky top-0 z-30 border-b border-hairline bg-surface">
        <div className="mx-auto flex h-13 max-w-[920px] items-center justify-between px-5 py-2.5">
          <div className="flex items-center gap-3">
            <Link href="/" className="flex items-baseline gap-2 text-ink no-underline">
              <span className="font-serif text-[21px] font-semibold tracking-tight">
                Parakh
              </span>
              <span className="font-serif text-[16px] text-red-pen">परख</span>
            </Link>
            <span className="rounded-[2px] border border-red-pen/30 bg-warn px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-red-pen">
              Live Demo
            </span>
          </div>
          <div className="flex items-center gap-3 text-[13px]">
            <Link
              href="/exams"
              className="hidden text-ink-muted hover:text-ink sm:inline"
            >
              Class workspace
            </Link>
            <Link
              href="/login"
              className="inline-flex h-8 items-center gap-1.5 rounded-[2px] bg-ink px-3 text-[12px] font-medium text-surface hover:bg-red-pen"
            >
              Faculty sign in <ArrowRight size={12} />
            </Link>
          </div>
        </div>
      </header>

      {/* Portrait Studio Container */}
      <main className="mx-auto max-w-[780px] px-4 py-8 sm:px-6">
        <div className="no-print mb-6 border-b border-hairline pb-5">
          <Link
            href="/"
            className="mb-3 inline-flex items-center gap-1 text-[12px] text-ink-muted hover:text-ink"
          >
            <ArrowLeft size={13} /> Back to overview
          </Link>
          <h1 className="font-serif text-[32px] font-medium leading-tight text-ink sm:text-[36px]">
            Live AI Answer-Sheet Evaluator
          </h1>
          <p className="mt-2 text-[14px] leading-relaxed text-ink-muted">
            Upload any PDF, JPG, PNG, WebP, or HEIC photo of a handwritten answer sheet. No exam setup needed — Parakh reads the handwriting, constructs a rubric, awards marks with quoted evidence, and writes the accurate model answer with an in-depth explanation.
          </p>
        </div>

        {/* Step 1: Upload Sheet (hidden when printing result) */}
        {!result ? (
          <section className="no-print flex flex-col gap-5">
            {/* Portrait Dropzone */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragActive(false);
                if (e.dataTransfer.files?.length) {
                  void ingestFiles(e.dataTransfer.files);
                }
              }}
              className={`flex flex-col items-center justify-center rounded-sm border border-dashed px-6 py-10 text-center transition-colors ${
                dragActive
                  ? "border-red-pen bg-warn"
                  : "border-ink/30 bg-surface hover:border-ink"
              }`}
            >
              <UploadSimple size={28} className="text-red-pen" />
              <h2 className="mt-3 font-serif text-[22px] font-medium text-ink">
                Drop an answer sheet PDF or page photo
              </h2>
              <p className="mt-1 max-w-md text-[13px] text-ink-muted">
                Accepts <strong>PDF, JPG, PNG, WebP, HEIC</strong> — supports <strong>100 to 1,000+ pages per PDF</strong> via automatic streaming batches using the <strong>IJSREM (Feb 2025)</strong> framework.
              </p>

              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept="image/*,application/pdf,.heic,.heif"
                capture="environment"
                className="sr-only"
                onChange={(e) => {
                  if (e.target.files) void ingestFiles(e.target.files);
                }}
              />

              <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex h-10 items-center gap-2 rounded-[2px] bg-ink px-5 text-[13px] font-medium text-surface transition-colors hover:bg-red-pen"
                >
                  <UploadSimple size={15} /> Choose PDF or images
                </button>
              </div>

              <div className="mt-5 flex flex-wrap items-center justify-center gap-2 border-t border-hairline pt-4 text-[12px] text-ink-muted">
                <span>No file handy? Try a sample:</span>
                <button
                  type="button"
                  onClick={() => void loadSample("neat")}
                  className="rounded-[2px] border border-hairline bg-paper px-2.5 py-1 font-medium text-ink hover:border-red-pen hover:text-red-pen"
                >
                  Neat script (2 pages)
                </button>
                <button
                  type="button"
                  onClick={() => void loadSample("messy")}
                  className="rounded-[2px] border border-hairline bg-paper px-2.5 py-1 font-medium text-ink hover:border-red-pen hover:text-red-pen"
                >
                  Messy script (1 page)
                </button>
              </div>
            </div>

            {prepMessage ? (
              <p aria-live="polite" className="text-[13px] text-ink-muted">
                {prepMessage}
              </p>
            ) : null}

            {/* Staged portrait thumbnails */}
            {pages.length > 0 ? (
              <div className="rounded-sm border border-hairline bg-surface p-4">
                <div className="mb-3 flex items-center justify-between">
                  <span className="font-mono text-[12px] font-medium text-ink tabular-nums">
                    {pages.length} page{pages.length === 1 ? "" : "s"} queued (portrait preview)
                  </span>
                  <button
                    type="button"
                    onClick={handleResetAll}
                    className="text-[12px] text-ink-muted hover:text-red-pen"
                  >
                    Clear all
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {pages.map((p, idx) => (
                    <div
                      key={p.id}
                      className="flex flex-col gap-1.5 rounded-[2px] border border-hairline bg-well p-2"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={p.previewUrl}
                        alt={`Page ${idx + 1}: ${p.sourceName}`}
                        className="aspect-[3/4] w-full border border-hairline bg-surface object-contain"
                      />
                      <div className="flex items-center justify-between text-ink-muted">
                        <span className="font-mono text-[11px] font-medium text-ink tabular-nums">
                          Page {idx + 1}
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            aria-label="Move page left"
                            disabled={idx === 0}
                            onClick={() => handleMove(idx, -1)}
                            className="p-0.5 hover:text-ink disabled:opacity-30"
                          >
                            <ArrowLeft size={13} />
                          </button>
                          <button
                            type="button"
                            aria-label="Move page right"
                            disabled={idx === pages.length - 1}
                            onClick={() => handleMove(idx, 1)}
                            className="p-0.5 hover:text-ink disabled:opacity-30"
                          >
                            <ArrowRight size={13} />
                          </button>
                          <button
                            type="button"
                            aria-label="Rotate page 90 degrees"
                            onClick={() => void handleRotate(p.id)}
                            className="p-0.5 hover:text-ink"
                          >
                            <ArrowClockwise size={13} />
                          </button>
                          <button
                            type="button"
                            aria-label="Remove page"
                            onClick={() => handleRemove(p.id)}
                            className="p-0.5 hover:text-red-pen"
                          >
                            <Trash size={13} />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            {/* Optional grading parameters */}
            <div className="grid grid-cols-1 gap-3 rounded-sm border border-hairline bg-surface p-4 sm:grid-cols-12">
              <label className="flex flex-col gap-1 sm:col-span-5">
                <span className="text-[12px] font-medium text-ink-muted">
                  Subject <span className="font-normal">(optional)</span>
                </span>
                <input
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Auto-detect from sheet"
                  className="h-9 rounded-sm border border-hairline bg-paper px-3 text-[13px] text-ink"
                />
              </label>

              <label className="flex flex-col gap-1 sm:col-span-3">
                <span className="text-[12px] font-medium text-ink-muted">
                  Marks / question
                </span>
                <select
                  value={maxMarks}
                  onChange={(e) => setMaxMarks(e.target.value)}
                  className="h-9 rounded-sm border border-hairline bg-paper px-2.5 font-mono text-[13px] text-ink tabular-nums"
                >
                  <option value="">Auto</option>
                  <option value="5">5 marks</option>
                  <option value="10">10 marks</option>
                  <option value="15">15 marks</option>
                  <option value="20">20 marks</option>
                </select>
              </label>

              <label className="flex flex-col gap-1 sm:col-span-4">
                <span className="text-[12px] font-medium text-ink-muted">
                  Question hint <span className="font-normal">(optional)</span>
                </span>
                <input
                  value={questionHint}
                  onChange={(e) => setQuestionHint(e.target.value)}
                  placeholder="e.g. Define osmosis"
                  className="h-9 rounded-sm border border-hairline bg-paper px-3 text-[13px] text-ink"
                />
              </label>

              <label className="flex items-center gap-2 border-t border-hairline pt-2.5 text-[12px] text-ink sm:col-span-12">
                <input
                  type="checkbox"
                  checked={usePreprocessing}
                  onChange={(e) => setUsePreprocessing(e.target.checked)}
                  className="accent-[#b3261e]"
                />
                <span>
                  <strong>IJSREM Pre-processing:</strong> Apply grayscale luminance, soft binarization, and noise reduction before OCR (Section III.A)
                </span>
              </label>
            </div>

            {pendingLargePdf ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-ink/30 bg-surface px-4 py-3 text-[13px]">
                <div>
                  <p className="font-semibold text-ink">
                    Large PDF queued: {pendingLargePdf.file.name}
                  </p>
                  <p className="font-mono text-[12px] text-ink-muted tabular-nums">
                    {pendingLargePdf.numPages} pages · {Math.ceil(pendingLargePdf.numPages / ANALYZE_BATCH_SIZE)} streaming batches (up to {MAX_DEMO_PAGES} pages supported)
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPendingLargePdf(null)}
                  className="text-[12px] text-red-pen hover:underline"
                >
                  Remove
                </button>
              </div>
            ) : null}

            {error ? (
              <ErrorBanner
                title="Evaluation failed"
                message={error}
                hint="Verify the uploaded pages are readable and try again."
                onRetry={() => void handleAnalyze()}
              />
            ) : null}

            {/* Primary Analyze Action */}
            <button
              type="button"
              onClick={() => void handleAnalyze()}
              disabled={(pages.length === 0 && !pendingLargePdf) || analyzing}
              className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-[2px] bg-ink text-[15px] font-medium text-surface transition-colors hover:bg-red-pen disabled:cursor-not-allowed disabled:opacity-45"
            >
              {analyzing ? (
                <>
                  <CircleNotch size={18} className="animate-spin" />
                  {batchProgress
                    ? `Evaluating pages ${batchProgress.donePages}/${batchProgress.totalPages} (Batch ${batchProgress.batchNo}/${batchProgress.totalBatches})…`
                    : "Evaluating answer sheet…"}
                </>
              ) : (
                <>
                  Analyze answer sheet (
                  {pendingLargePdf
                    ? `${pendingLargePdf.numPages} pages · streamed`
                    : `${pages.length} page${pages.length === 1 ? "" : "s"}`}
                  )
                  <ArrowRight size={16} />
                </>
              )}
            </button>

            {/* Live Stage Progress */}
            {analyzing ? (
              <div
                aria-live="polite"
                className="rounded-sm border border-hairline bg-surface p-5"
              >
                <p className="mb-3 font-mono text-[11px] font-semibold uppercase tracking-wider text-red-pen">
                  Parakh evaluation pipeline running
                </p>
                <ul className="flex flex-col gap-2.5 text-[13px]">
                  {PROGRESS_STAGES.map((label, idx) => {
                    const done = idx < stageIdx;
                    const active = idx === stageIdx;
                    return (
                      <li key={label} className="flex items-center gap-2.5">
                        {done ? (
                          <Check size={15} weight="bold" className="shrink-0 text-approved" />
                        ) : active ? (
                          <CircleNotch size={15} className="shrink-0 animate-spin text-red-pen" />
                        ) : (
                          <span className="h-3.5 w-3.5 shrink-0 rounded-full border border-hairline" />
                        )}
                        <span className={active ? "font-medium text-ink" : done ? "text-ink-muted" : "text-ink-muted/60"}>
                          {label}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : null}
          </section>
        ) : (
          /* Step 3: Portrait Graded Result Sheet */
          <article className="print-sheet flex flex-col gap-6">
            {/* Mode badge */}
            <div
              className={`no-print flex flex-wrap items-center justify-between gap-3 rounded-sm border px-4 py-2.5 text-[13px] ${
                result.analysis_mode === "gemini_live"
                  ? "border-approved/40 bg-surface text-approved"
                  : "border-red-pen/30 bg-warn text-ink"
              }`}
            >
              <span className="flex items-center gap-2">
                {result.analysis_mode === "gemini_live" ? (
                  <>
                    <Check size={15} weight="bold" />
                    <strong>Live Gemini Vision analysis</strong> ·{" "}
                    <span className="font-mono text-[12px]">{result.model_used}</span>
                  </>
                ) : (
                  <>
                    <WarningCircle size={15} className="shrink-0 text-red-pen" />
                    <span>
                      <strong>Preview mode:</strong> add{" "}
                      <code className="font-mono text-[12px]">GEMINI_API_KEY</code> in Vercel Settings → Environment Variables to analyze arbitrary handwriting with live Gemini Vision.
                    </span>
                  </>
                )}
              </span>
              <span className="font-mono text-[11px] text-ink-muted tabular-nums">
                {(result.latency_ms / 1000).toFixed(1)}s
              </span>
            </div>

            {/* Score Header Card */}
            <header className="rounded-sm border border-ink bg-surface p-6">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-red-pen">
                    Parakh Evaluation Sheet
                  </span>
                  <h2 className="mt-1 font-serif text-[28px] font-medium leading-tight text-ink">
                    {result.detected_subject}
                  </h2>
                  {result.student_name_detected ? (
                    <p className="mt-0.5 text-[13px] text-ink-muted">
                      Student detected: <strong className="text-ink">{result.student_name_detected}</strong>
                    </p>
                  ) : null}
                  <p className="mt-3 max-w-xl text-[14px] leading-relaxed text-ink">
                    {result.overall_summary}
                  </p>
                </div>

                <div className="flex flex-col items-center">
                  <MarginMark
                    marks={result.total_awarded}
                    maxMarks={result.total_max}
                    size="lg"
                  />
                  <span className="mt-1 font-mono text-[13px] font-semibold text-ink tabular-nums">
                    {result.percentage}%
                  </span>
                </div>
              </div>

              {result.class_counts ? (
                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-hairline pt-3 text-[11px] font-mono tabular-nums">
                  <span className="mr-1 uppercase tracking-wide text-ink-muted">
                    IJSREM 4-Class:
                  </span>
                  <span className="rounded-[2px] border border-approved/30 bg-paper px-2 py-0.5 text-approved">
                    Correct: {result.class_counts.correct}
                  </span>
                  <span className="rounded-[2px] border border-ink/25 bg-paper px-2 py-0.5 text-ink">
                    Partial: {result.class_counts.partial}
                  </span>
                  <span className="rounded-[2px] border border-red-pen/30 bg-warn px-2 py-0.5 text-red-pen">
                    Incorrect: {result.class_counts.incorrect}
                  </span>
                  <span className="rounded-[2px] border border-hairline bg-paper px-2 py-0.5 text-ink-muted">
                    Unanswered: {result.class_counts.unanswered}
                  </span>
                  {result.preprocessing_applied ? (
                    <span className="ml-auto rounded-[2px] border border-hairline bg-paper px-2 py-0.5 text-ink-muted">
                      Pre-processed (Binarized)
                    </span>
                  ) : null}
                </div>
              ) : null}

              {result.flags_summary.length > 0 ? (
                <div className="mt-4 flex flex-wrap gap-2 border-t border-hairline pt-3">
                  {result.flags_summary.map((flag) => (
                    <span
                      key={flag}
                      className="inline-flex items-center gap-1 rounded-[2px] border border-red-pen/30 bg-warn px-2 py-0.5 text-[12px] font-medium text-red-pen"
                    >
                      <WarningCircle size={12} /> {flag}
                    </span>
                  ))}
                </div>
              ) : null}
            </header>

            {/* Portrait Uploaded Scan Viewer */}
            {pages.length > 0 ? (
              <section className="no-print overflow-hidden rounded-sm border border-hairline bg-well">
                <div className="flex items-center justify-between border-b border-hairline bg-surface px-4 py-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
                      Uploaded scan
                    </span>
                    <div className="flex gap-1">
                      {pages.map((p, idx) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => setActivePreviewPage(idx)}
                          className={`rounded-[2px] border px-2 py-0.5 font-mono text-[11px] tabular-nums ${
                            idx === activePreviewPage
                              ? "border-ink bg-paper font-semibold text-ink"
                              : "border-hairline bg-surface text-ink-muted hover:text-ink"
                          }`}
                        >
                          p.{idx + 1}
                        </button>
                      ))}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setZoomed((z) => !z)}
                    className="text-[12px] font-medium text-ink-muted hover:text-ink"
                  >
                    {zoomed ? "Fit portrait" : "Zoom in"}
                  </button>
                </div>
                <div className="flex max-h-[520px] justify-center overflow-auto p-4">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={pages[activePreviewPage]?.previewUrl}
                    alt={`Uploaded page ${activePreviewPage + 1}`}
                    onClick={() => setZoomed((z) => !z)}
                    className={`cursor-zoom-in border border-hairline bg-surface transition-all ${
                      zoomed ? "w-[160%] max-w-none cursor-zoom-out" : "max-h-[480px] w-auto"
                    }`}
                  />
                </div>
              </section>
            ) : null}

            {/* Per-Question Portrait Evaluation Stack */}
            <div className="flex flex-col gap-5">
              {result.questions.map((q) => (
                <section
                  key={q.question_number}
                  className="print-avoid-break rounded-sm border border-hairline bg-surface p-6"
                >
                  <div className="flex items-start justify-between gap-4 border-b border-hairline pb-4">
                    <div>
                      <span className="font-mono text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
                        Q{q.question_number} · {q.detected_topic} · Page{" "}
                        {q.page_refs.join(", ")}
                      </span>
                      <h3 className="mt-1 font-serif text-[20px] font-medium leading-snug text-ink">
                        {q.question_summary}
                      </h3>
                      <div className="mt-2 flex flex-wrap items-center gap-3 text-[12px] text-ink-muted">
                        <span
                          className={`rounded-[2px] border px-1.5 py-0.5 font-mono text-[11px] font-semibold ${
                            q.answer_class === "Correct Answer"
                              ? "border-approved/40 bg-paper text-approved"
                              : q.answer_class === "Partial Answer"
                                ? "border-ink/30 bg-paper text-ink"
                                : "border-red-pen/35 bg-warn text-red-pen"
                          }`}
                        >
                          {q.answer_class}
                        </span>
                        <span>
                          Cosine match:{" "}
                          <span className="font-mono font-semibold text-ink tabular-nums">
                            {q.semantic_similarity_pct}%
                          </span>
                        </span>
                        <span>
                          Tokens:{" "}
                          <span className="font-mono text-ink tabular-nums">
                            {q.token_count}
                          </span>
                        </span>
                        <span>
                          Legibility:{" "}
                          <span className="font-mono text-ink tabular-nums">
                            {Math.round(q.legibility * 100)}%
                          </span>
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          Confidence: <ConfidenceMeter confidence={q.confidence} />
                        </span>
                      </div>
                    </div>
                    <MarginMark
                      marks={q.awarded_marks}
                      maxMarks={q.max_marks}
                      size="md"
                    />
                  </div>

                  {/* Student Transcript with live Fail-Loudly Edit & 2s Re-grade */}
                  <div className="mt-4">
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <h4 className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                        Student answer (transcribed verbatim)
                      </h4>
                      <button
                        type="button"
                        onClick={() => {
                          if (editingQ === q.question_number) {
                            setEditingQ(null);
                          } else {
                            setDraftTranscript(q.student_transcript);
                            setEditingQ(q.question_number);
                          }
                        }}
                        className="no-print inline-flex items-center gap-1 text-[12px] font-medium text-ink-muted hover:text-red-pen"
                      >
                        <PencilSimple size={12} />
                        {editingQ === q.question_number ? "Cancel edit" : "Fix word & re-grade"}
                      </button>
                    </div>
                    {editingQ === q.question_number ? (
                      <div className="flex flex-col gap-2">
                        <textarea
                          rows={4}
                          value={draftTranscript}
                          onChange={(e) => setDraftTranscript(e.target.value)}
                          className="w-full rounded-sm border border-ink/40 bg-paper p-3 text-[13px] leading-relaxed text-ink"
                        />
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] text-ink-muted">
                            Runs only the fast text-grading pass — zero re-scan required.
                          </span>
                          <button
                            type="button"
                            disabled={regradingQ === q.question_number}
                            onClick={() => void handleDemoRegrade(q.question_number)}
                            className="inline-flex h-8 items-center gap-1.5 rounded-[2px] bg-ink px-3 text-[12px] font-medium text-surface hover:bg-red-pen disabled:opacity-50"
                          >
                            {regradingQ === q.question_number ? (
                              <>
                                <CircleNotch size={12} className="animate-spin" /> Re-grading…
                              </>
                            ) : (
                              "Re-grade (text only)"
                            )}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="rounded-sm border border-hairline bg-paper p-3.5 text-[13px] leading-relaxed text-ink">
                        {q.student_transcript
                          ? renderTranscript(q.student_transcript)
                          : "No written text detected for this question."}
                      </div>
                    )}
                  </div>

                  {/* Rubric Breakdown with inline Rubric Ripple */}
                  <div className="mt-4">
                    <div className="mb-2 flex items-center justify-between">
                      <h4 className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                        Rubric breakdown &amp; evidence
                      </h4>
                      <span className="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-wide text-red-pen">
                        <Waves size={11} />{" "}
                        {rippleCount > 0 ? `${rippleCount} ripple rule${rippleCount === 1 ? "" : "s"}` : "Live calibration"}
                      </span>
                    </div>
                    <ul className="flex flex-col gap-2">
                      {q.rubric_breakdown.map((item, idx) => {
                        const full = item.awarded >= item.max_marks;
                        return (
                          <li
                            key={idx}
                            className="flex items-start gap-2.5 border-b border-hairline/70 pb-2 text-[13px] last:border-b-0 last:pb-0"
                          >
                            <span className="mt-0.5 shrink-0 font-bold text-red-pen">
                              {full ? (
                                <Check size={15} weight="bold" />
                              ) : (
                                <X size={15} weight="bold" />
                              )}
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-baseline justify-between gap-2">
                                <span className="text-ink">{item.criterion}</span>
                                <div className="flex shrink-0 items-center gap-1.5">
                                  <button
                                    type="button"
                                    aria-label="Decrease criterion mark by 0.5"
                                    disabled={item.awarded <= 0}
                                    onClick={() => handleInlineRipple(q.question_number, idx, -0.5)}
                                    className="no-print inline-flex h-5 w-5 items-center justify-center rounded-[2px] border border-hairline bg-paper font-mono text-[11px] text-ink hover:border-red-pen disabled:opacity-30"
                                  >
                                    −
                                  </button>
                                  <span className="min-w-[44px] text-center font-mono text-[12px] font-medium text-ink tabular-nums">
                                    {item.awarded}/{item.max_marks}
                                  </span>
                                  <button
                                    type="button"
                                    aria-label="Increase criterion mark by 0.5"
                                    disabled={item.awarded >= item.max_marks}
                                    onClick={() => handleInlineRipple(q.question_number, idx, 0.5)}
                                    className="no-print inline-flex h-5 w-5 items-center justify-center rounded-[2px] border border-hairline bg-paper font-mono text-[11px] text-ink hover:border-approved disabled:opacity-30"
                                  >
                                    +
                                  </button>
                                </div>
                              </div>
                              {item.evidence ? (
                                <blockquote className="mt-1 border-l-2 border-hairline pl-2 text-[12px] italic text-ink-muted">
                                  “{item.evidence}”
                                </blockquote>
                              ) : (
                                <span className="mt-0.5 block text-[11px] text-ink-muted">
                                  No supporting quote found in student answer.
                                </span>
                              )}
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </div>

                  {/* IJSREM Matched & Missing Keywords */}
                  {q.matched_keywords.length > 0 || q.missing_keywords.length > 0 ? (
                    <div className="mt-4 grid grid-cols-1 gap-3 rounded-sm border border-hairline bg-paper p-3.5 sm:grid-cols-2">
                      <div>
                        <h4 className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-approved">
                          Matched key terms ({q.matched_keywords.length})
                        </h4>
                        <div className="flex flex-wrap gap-1.5">
                          {q.matched_keywords.map((kw) => (
                            <span
                              key={kw}
                              className="rounded-[2px] border border-approved/30 bg-surface px-1.5 py-0.5 font-mono text-[11px] text-approved"
                            >
                              {kw}
                            </span>
                          ))}
                        </div>
                      </div>
                      <div>
                        <h4 className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-red-pen">
                          Missing key terms ({q.missing_keywords.length})
                        </h4>
                        <div className="flex flex-wrap gap-1.5">
                          {q.missing_keywords.length > 0 ? (
                            q.missing_keywords.map((kw) => (
                              <span
                                key={kw}
                                className="rounded-[2px] border border-red-pen/30 bg-warn px-1.5 py-0.5 font-mono text-[11px] text-red-pen"
                              >
                                {kw}
                              </span>
                            ))
                          ) : (
                            <span className="text-[11px] text-approved">All key terms covered</span>
                          )}
                        </div>
                      </div>
                    </div>
                  ) : null}

                  {/* Accurate Model Answer */}
                  <div className="mt-5 rounded-sm border border-approved/35 bg-paper p-4">
                    <h4 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-approved">
                      Accurate model answer (full marks reference)
                    </h4>
                    <p className="text-[13px] leading-relaxed text-ink">
                      {q.accurate_answer}
                    </p>
                  </div>

                  {/* In-Depth Explanation */}
                  <div className="mt-4">
                    <h4 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                      In-depth examiner explanation
                    </h4>
                    <p className="text-[13px] leading-relaxed text-ink">
                      {q.detailed_explanation}
                    </p>
                  </div>

                  {/* Strengths & Missing */}
                  <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="rounded-sm border border-hairline bg-paper p-3.5">
                      <h5 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-approved">
                        Strengths
                      </h5>
                      <ul className="flex flex-col gap-1.5 text-[12px] leading-snug text-ink">
                        {q.strengths.length > 0 ? (
                          q.strengths.map((s, idx) => (
                            <li key={idx} className="border-l-2 border-approved pl-2">
                              {s}
                            </li>
                          ))
                        ) : (
                          <li className="text-ink-muted">No clear strengths recorded.</li>
                        )}
                      </ul>
                    </div>

                    <div className="rounded-sm border border-hairline bg-paper p-3.5">
                      <h5 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-red-pen">
                        Missing or incorrect
                      </h5>
                      <ul className="flex flex-col gap-1.5 text-[12px] leading-snug text-ink">
                        {q.missing_or_incorrect.length > 0 ? (
                          q.missing_or_incorrect.map((m, idx) => (
                            <li key={idx} className="border-l-2 border-red-pen pl-2">
                              {m}
                            </li>
                          ))
                        ) : (
                          <li className="text-approved">All rubric points satisfied.</li>
                        )}
                      </ul>
                    </div>
                  </div>

                  {q.improvement_tip ? (
                    <div className="mt-4 flex items-start gap-2 rounded-sm border border-hairline bg-paper px-3.5 py-2.5 text-[12px] text-ink">
                      <Lightbulb size={15} className="mt-0.5 shrink-0 text-red-pen" />
                      <span>
                        <strong>How to score full marks:</strong> {q.improvement_tip}
                      </span>
                    </div>
                  ) : null}
                </section>
              ))}
            </div>

            {/* Bottom Action Bar */}
            <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-sm border border-hairline bg-surface p-4">
              <button
                type="button"
                onClick={handleResetAll}
                className="inline-flex h-9 items-center gap-1.5 rounded-[2px] border border-hairline bg-paper px-4 text-[13px] font-medium text-ink hover:border-ink"
              >
                <ArrowClockwise size={14} /> Analyze another sheet
              </button>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex h-9 items-center gap-1.5 rounded-[2px] border border-hairline bg-paper px-4 text-[13px] font-medium text-ink hover:border-ink"
                >
                  <Printer size={14} /> Print / PDF
                </button>
                <Link
                  href="/login"
                  className="inline-flex h-9 items-center gap-1.5 rounded-[2px] bg-ink px-4 text-[13px] font-medium text-surface hover:bg-red-pen"
                >
                  Sign in for full class grading <ArrowRight size={13} />
                </Link>
              </div>
            </div>
          </article>
        )}
      </main>
    </div>
  );
}
