"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  ArrowClockwise,
  CaretDown,
  CaretRight,
  Check,
  CheckCircle,
  CircleNotch,
  FileText,
  Lightbulb,
  PencilSimple,
  Printer,
  ShieldCheck,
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
const ANALYZE_BATCH_SIZE = 2; // Keeps every request safely under Vercel's 4.5 MB limit

async function blobToCompressedBase64(
  blob: Blob,
  maxDim = 1350,
  quality = 0.76,
): Promise<{ mimeType: string; dataBase64: string }> {
  const bitmap = await createImageBitmap(blob);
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

  const dataUrl = canvas.toDataURL("image/jpeg", quality);
  return { mimeType: "image/jpeg", dataBase64: dataUrl.split(",")[1] ?? "" };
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
  "Optimizing Question Paper & Student Answer Sheet pages",
  "Reading exact printed questions and verbatim handwriting",
  "Building strict rubric & verifying evidence quotes",
  "Applying IJSREM 2025 cosine similarity, key terms & 4-class scoring",
];

interface DemoStatus {
  gemini_configured: boolean;
  vision_model: string;
  text_model: string;
}

export default function LiveDemoPage() {
  const toast = useToast();
  const qInputRef = React.useRef<HTMLInputElement>(null);
  const sInputRef = React.useRef<HTMLInputElement>(null);

  const [serverStatus, setServerStatus] = React.useState<DemoStatus | null>(null);

  React.useEffect(() => {
    fetch("/api/demo/status")
      .then((r) => (r.ok ? r.json() : null))
      .then((d: DemoStatus | null) => {
        if (d) setServerStatus(d);
      })
      .catch(() => {});
  }, []);

  // REQUIRED Box 1: Question Paper
  const [questionPages, setQuestionPages] = React.useState<NormalizedPage[]>([]);
  const [questionPaperText, setQuestionPaperText] = React.useState("");
  const [showTextPaste, setShowTextPaste] = React.useState(false);
  const [qDrag, setQDrag] = React.useState(false);
  const [qPrepMessage, setQPrepMessage] = React.useState<string | null>(null);

  // REQUIRED Box 2: Student Answer Sheet
  const [studentPages, setStudentPages] = React.useState<NormalizedPage[]>([]);
  const [pendingLargePdf, setPendingLargePdf] = React.useState<{
    file: File;
    numPages: number;
  } | null>(null);
  const [sDrag, setSDrag] = React.useState(false);
  const [sPrepMessage, setSPrepMessage] = React.useState<string | null>(null);

  // Optional collapsed settings
  const [showOptions, setShowOptions] = React.useState(false);
  const [answerKeyText, setAnswerKeyText] = React.useState("");
  const [subject, setSubject] = React.useState("");
  const [maxMarks, setMaxMarks] = React.useState<string>("");
  const [questionHint, setQuestionHint] = React.useState("");
  const [usePreprocessing, setUsePreprocessing] = React.useState(true);

  // Execution & Results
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

  // Inline Edit & Re-grade + Rubric Ripple
  const [editingQ, setEditingQ] = React.useState<number | null>(null);
  const [draftTranscript, setDraftTranscript] = React.useState("");
  const [regradingQ, setRegradingQ] = React.useState<number | null>(null);
  const [rippleCount, setRippleCount] = React.useState(0);

  const hasQuestionPaper =
    questionPages.length > 0 || questionPaperText.trim().length > 0;
  const hasStudentSheet = studentPages.length > 0 || pendingLargePdf !== null;
  const canEvaluate = hasQuestionPaper && hasStudentSheet && !analyzing;

  React.useEffect(() => {
    if (!analyzing) {
      setStageIdx(0);
      return;
    }
    const timer = setInterval(() => {
      setStageIdx((prev) => Math.min(PROGRESS_STAGES.length - 1, prev + 1));
    }, 2400);
    return () => clearInterval(timer);
  }, [analyzing]);

  async function ingestQuestionFiles(fileList: FileList | File[]) {
    const incoming = Array.from(fileList);
    if (incoming.length === 0) return;
    try {
      setError(null);
      setQPrepMessage("Loading Question Paper…");
      const normalized = await normalizeFiles(
        incoming,
        questionPages.length,
        (m) => setQPrepMessage(m),
      );
      setQuestionPages((prev) => [...prev, ...normalized.slice(0, 12 - prev.length)]);
      setResult(null);
    } catch (err) {
      toast.push(
        err instanceof Error ? err.message : "Could not read Question Paper.",
        "error",
      );
    } finally {
      setQPrepMessage(null);
      if (qInputRef.current) qInputRef.current.value = "";
    }
  }

  async function ingestStudentFiles(fileList: FileList | File[]) {
    const incoming = Array.from(fileList);
    if (incoming.length === 0) return;

    if (incoming.length === 1 && incoming[0] && isPdfFile(incoming[0])) {
      try {
        setError(null);
        setSPrepMessage("Reading PDF page count…");
        const stream = await openPdfStream(incoming[0]);
        const count = stream.numPages;
        await stream.destroy();
        if (count > 12) {
          studentPages.forEach((p) => URL.revokeObjectURL(p.previewUrl));
          setStudentPages([]);
          setPendingLargePdf({ file: incoming[0], numPages: count });
          setResult(null);
          toast.push(
            `Queued ${count} pages in automatic streaming batches (${Math.ceil(count / ANALYZE_BATCH_SIZE)} batches).`,
            "success",
          );
          return;
        }
      } catch (err) {
        toast.push(err instanceof Error ? err.message : "Could not read PDF.", "error");
        setSPrepMessage(null);
        return;
      } finally {
        setSPrepMessage(null);
        if (sInputRef.current) sInputRef.current.value = "";
      }
    }

    try {
      setError(null);
      setPendingLargePdf(null);
      setSPrepMessage("Loading Student Answer Sheet…");
      const normalized = await normalizeFiles(
        incoming,
        studentPages.length,
        (msg) => setSPrepMessage(msg),
        { applyPreprocessing: usePreprocessing },
      );
      setStudentPages((prev) => [...prev, ...normalized]);
      setResult(null);
      setActivePreviewPage(0);
    } catch (err) {
      toast.push(
        err instanceof Error ? err.message : "Could not process this file.",
        "error",
      );
    } finally {
      setSPrepMessage(null);
      if (sInputRef.current) sInputRef.current.value = "";
    }
  }

  async function handleRotateStudent(id: string) {
    const target = studentPages.find((p) => p.id === id);
    if (!target) return;
    try {
      const rotated = await rotatePage90(target);
      setStudentPages((prev) => prev.map((p) => (p.id === id ? rotated : p)));
    } catch {
      toast.push("Could not rotate this page.", "error");
    }
  }

  function handleResetAll() {
    cancelRef.current = true;
    studentPages.forEach((p) => URL.revokeObjectURL(p.previewUrl));
    questionPages.forEach((p) => URL.revokeObjectURL(p.previewUrl));
    setStudentPages([]);
    setQuestionPages([]);
    setQuestionPaperText("");
    setAnswerKeyText("");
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
    return {
      ...result,
      questions: nextQuestions,
      total_awarded: totalAwarded,
      total_max: totalMax,
      percentage: totalMax > 0 ? Math.round((totalAwarded / totalMax) * 1000) / 10 : 0,
      class_counts: {
        correct: nextQuestions.filter((q) => q.answer_class === "Correct Answer").length,
        partial: nextQuestions.filter((q) => q.answer_class === "Partial Answer").length,
        incorrect: nextQuestions.filter((q) => q.answer_class === "Incorrect Answer").length,
        unanswered: nextQuestions.filter((q) => q.answer_class === "Unanswered").length,
      },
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
        `Re-graded Q${qNum} via live text pass (${(body.latency_ms / 1000).toFixed(1)}s).`,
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
    toast.push("Rubric Ripple applied — marks recalculated in code.", "success");
  }

  async function handleAnalyze() {
    if (!hasQuestionPaper || !hasStudentSheet) {
      setError(
        "Both the Question Paper and the Student Answer Sheet are required at the same time before evaluation can start.",
      );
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
      const encodedQuestions = await Promise.all(
        questionPages.slice(0, 12).map(async (p, idx) => {
          const { mimeType, dataBase64 } = await blobToCompressedBase64(p.blob, 960, 0.64);
          return { mimeType, dataBase64, pageNo: idx + 1 };
        }),
      );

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

      const sendBatch = async (
        batchImages: Array<{ mimeType: string; dataBase64: string; pageNo: number }>,
      ) => {
        const res = await fetch("/api/demo/analyze", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            images: batchImages,
            question_images: encodedQuestions.length > 0 ? encodedQuestions : undefined,
            question_paper_text: questionPaperText.trim() || undefined,
            answer_key_text: answerKeyText.trim() || undefined,
            subject: subject.trim() || undefined,
            question_hint: questionHint.trim() || undefined,
            max_marks_per_question: maxPerQ,
            preprocessing_applied: usePreprocessing,
          }),
        });
        const body = await res.json().catch(() => null);
        if (!res.ok) {
          throw new Error(body?.error?.message ?? "Evaluation failed.");
        }
        return body as InstantAnalyzeResponse;
      };

      if (pendingLargePdf) {
        const stream = await openPdfStream(pendingLargePdf.file);
        const totalPages = stream.numPages;
        const totalBatches = Math.ceil(totalPages / ANALYZE_BATCH_SIZE);
        try {
          for (
            let start = 1, batchNo = 1;
            start <= totalPages;
            start += ANALYZE_BATCH_SIZE, batchNo += 1
          ) {
            if (cancelRef.current) break;
            const end = Math.min(totalPages, start + ANALYZE_BATCH_SIZE - 1);
            setBatchProgress({ donePages: start - 1, totalPages, batchNo, totalBatches });

            const rendered = await stream.renderRange(start, end, {
              maxDim: 1280,
              quality: 0.72,
              applyPreprocessing: usePreprocessing,
            });
            const encoded = await Promise.all(
              rendered.map(async (p, idx) => {
                const { mimeType, dataBase64 } = await blobToCompressedBase64(p.blob, 1280, 0.72);
                URL.revokeObjectURL(p.previewUrl);
                return { mimeType, dataBase64, pageNo: start + idx };
              }),
            );
            const batchRes = await sendBatch(encoded);
            mergeBatch(batchRes);
            setBatchProgress({ donePages: end, totalPages, batchNo, totalBatches });
          }
        } finally {
          await stream.destroy();
          setBatchProgress(null);
        }
      } else {
        const totalPages = studentPages.length;
        const totalBatches = Math.ceil(totalPages / ANALYZE_BATCH_SIZE);
        for (
          let start = 0, batchNo = 1;
          start < totalPages;
          start += ANALYZE_BATCH_SIZE, batchNo += 1
        ) {
          if (cancelRef.current) break;
          const slice = studentPages.slice(start, start + ANALYZE_BATCH_SIZE);
          setBatchProgress({ donePages: start, totalPages, batchNo, totalBatches });

          const encoded = await Promise.all(
            slice.map(async (p, idx) => {
              const { mimeType, dataBase64 } = await blobToCompressedBase64(p.blob);
              return { mimeType, dataBase64, pageNo: start + idx + 1 };
            }),
          );
          const batchRes = await sendBatch(encoded);
          mergeBatch(batchRes);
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
        toast.push("Paper evaluation complete.", "success");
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
      {/* Header */}
      <header className="no-print sticky top-0 z-30 border-b border-hairline bg-surface">
        <div className="mx-auto flex max-w-[920px] items-center justify-between px-5 py-2.5">
          <div className="flex items-center gap-3">
            <Link href="/" className="flex items-baseline gap-2 text-ink no-underline">
              <span className="font-serif text-[21px] font-semibold tracking-tight">
                Parakh
              </span>
              <span className="font-serif text-[16px] text-red-pen">परख</span>
            </Link>
            <span className="rounded-[2px] border border-red-pen/30 bg-warn px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-red-pen">
              Live Evaluator
            </span>
          </div>
          <div className="flex items-center gap-3 text-[13px]">
            <Link href="/exams" className="hidden text-ink-muted hover:text-ink sm:inline">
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

      <main className="mx-auto max-w-[820px] px-4 py-8 sm:px-6">
        <div className="no-print mb-6 border-b border-hairline pb-5">
          <Link
            href="/"
            className="mb-3 inline-flex items-center gap-1 text-[12px] text-ink-muted hover:text-ink"
          >
            <ArrowLeft size={13} /> Back to overview
          </Link>
          <h1 className="font-serif text-[32px] font-medium leading-tight text-ink sm:text-[38px]">
            Upload two files. Get teacher-grade marks.
          </h1>
          <p className="mt-2 text-[15px] leading-relaxed text-ink-muted">
            <strong className="text-ink">Both uploads are required together:</strong> attach the Question Paper and the Student Answer Sheet. Without both, Parakh will not evaluate — zero guessing, zero dummy answers.
          </p>
        </div>

        {/* One-time server config notice (only visible if server owner hasn't added GEMINI_API_KEY yet) */}
        {!result && serverStatus && !serverStatus.gemini_configured ? (
          <div
            role="note"
            className="no-print mb-5 flex items-start gap-2.5 rounded-sm border border-red-pen/35 bg-warn px-4 py-3 text-[13px]"
          >
            <WarningCircle size={17} className="mt-0.5 shrink-0 text-red-pen" />
            <div>
              <p className="font-semibold text-red-pen">
                One-time owner setup required on Vercel
              </p>
              <p className="mt-0.5 text-ink">
                Visitors and teachers never need an API key. Add{" "}
                <code className="font-mono text-[12px]">GEMINI_API_KEY</code> once inside{" "}
                <strong>Vercel → Settings → Environment Variables</strong> and redeploy — Gemini Vision then powers every evaluation automatically with zero fake fallback data.
              </p>
            </div>
          </div>
        ) : null}

        {/* Minimal 2-Box Required Intake Form */}
        {!result ? (
          <section className="no-print flex flex-col gap-5">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {/* BOX 1: QUESTION PAPER (REQUIRED) */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setQDrag(true);
                }}
                onDragLeave={() => setQDrag(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setQDrag(false);
                  if (e.dataTransfer.files?.length) {
                    void ingestQuestionFiles(e.dataTransfer.files);
                  }
                }}
                className={`flex flex-col rounded-sm border p-5 transition-colors ${
                  qDrag
                    ? "border-red-pen bg-warn"
                    : hasQuestionPaper
                      ? "border-approved/50 bg-surface"
                      : "border-dashed border-ink/35 bg-surface"
                }`}
              >
                <div className="mb-3 flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-ink">
                    <FileText size={16} className="text-red-pen" />
                    1. Question Paper
                  </span>
                  <span
                    className={`rounded-[2px] border px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase ${
                      hasQuestionPaper
                        ? "border-approved/40 bg-paper text-approved"
                        : "border-red-pen/35 bg-warn text-red-pen"
                    }`}
                  >
                    {hasQuestionPaper ? "Ready" : "Required"}
                  </span>
                </div>

                <p className="text-[12px] leading-snug text-ink-muted">
                  PDF, JPG, PNG, WebP, or HEIC of the exact questions &amp; marks.
                </p>

                <input
                  ref={qInputRef}
                  type="file"
                  multiple
                  accept="image/*,application/pdf,.heic,.heif"
                  className="sr-only"
                  onChange={(e) => {
                    if (e.target.files) void ingestQuestionFiles(e.target.files);
                  }}
                />

                <button
                  type="button"
                  onClick={() => qInputRef.current?.click()}
                  className="mt-4 inline-flex h-10 w-full items-center justify-center gap-2 rounded-[2px] border border-ink bg-paper text-[13px] font-medium text-ink transition-colors hover:bg-ink hover:text-surface"
                >
                  <UploadSimple size={15} />
                  {questionPages.length > 0
                    ? `Add more QP pages (${questionPages.length})`
                    : "Upload Question Paper"}
                </button>

                {qPrepMessage ? (
                  <p className="mt-2 text-[12px] text-ink-muted">{qPrepMessage}</p>
                ) : null}

                {questionPages.length > 0 ? (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {questionPages.map((p, idx) => (
                      <div
                        key={p.id}
                        className="flex flex-col gap-1 rounded-[2px] border border-hairline bg-well p-1"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={p.previewUrl}
                          alt={`Question paper page ${idx + 1}`}
                          className="h-20 w-[60px] bg-surface object-contain"
                        />
                        <div className="flex items-center justify-between font-mono text-[10px] text-ink-muted">
                          <span>QP {idx + 1}</span>
                          <button
                            type="button"
                            aria-label="Remove question page"
                            onClick={() =>
                              setQuestionPages((prev) => {
                                URL.revokeObjectURL(p.previewUrl);
                                return prev.filter((item) => item.id !== p.id);
                              })
                            }
                            className="hover:text-red-pen"
                          >
                            <Trash size={11} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : null}

                <button
                  type="button"
                  onClick={() => setShowTextPaste((v) => !v)}
                  className="mt-auto pt-3 text-left text-[12px] font-medium text-ink-muted hover:text-ink"
                >
                  {showTextPaste ? "− Hide text input" : "+ Or paste question text instead"}
                </button>

                {showTextPaste ? (
                  <textarea
                    rows={3}
                    value={questionPaperText}
                    onChange={(e) => setQuestionPaperText(e.target.value)}
                    placeholder="Paste exact questions and marks (e.g. Q1 (5 marks): ...)"
                    className="mt-2 w-full rounded-sm border border-hairline bg-paper p-2.5 text-[12px] leading-relaxed text-ink"
                  />
                ) : null}
              </div>

              {/* BOX 2: STUDENT ANSWER SHEET (REQUIRED) */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setSDrag(true);
                }}
                onDragLeave={() => setSDrag(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setSDrag(false);
                  if (e.dataTransfer.files?.length) {
                    void ingestStudentFiles(e.dataTransfer.files);
                  }
                }}
                className={`flex flex-col rounded-sm border p-5 transition-colors ${
                  sDrag
                    ? "border-red-pen bg-warn"
                    : hasStudentSheet
                      ? "border-approved/50 bg-surface"
                      : "border-dashed border-ink/35 bg-surface"
                }`}
              >
                <div className="mb-3 flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-ink">
                    <UploadSimple size={16} className="text-red-pen" />
                    2. Student Answer Sheet
                  </span>
                  <span
                    className={`rounded-[2px] border px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase ${
                      hasStudentSheet
                        ? "border-approved/40 bg-paper text-approved"
                        : "border-red-pen/35 bg-warn text-red-pen"
                    }`}
                  >
                    {hasStudentSheet ? "Ready" : "Required"}
                  </span>
                </div>

                <p className="text-[12px] leading-snug text-ink-muted">
                  PDF, JPG, PNG, WebP, or HEIC — supports up to{" "}
                  <strong>{MAX_DEMO_PAGES} pages</strong> streamed automatically.
                </p>

                <input
                  ref={sInputRef}
                  type="file"
                  multiple
                  accept="image/*,application/pdf,.heic,.heif"
                  capture="environment"
                  className="sr-only"
                  onChange={(e) => {
                    if (e.target.files) void ingestStudentFiles(e.target.files);
                  }}
                />

                <button
                  type="button"
                  onClick={() => sInputRef.current?.click()}
                  className="mt-4 inline-flex h-10 w-full items-center justify-center gap-2 rounded-[2px] bg-ink text-[13px] font-medium text-surface transition-colors hover:bg-red-pen"
                >
                  <UploadSimple size={15} />
                  {hasStudentSheet
                    ? pendingLargePdf
                      ? `Replace PDF (${pendingLargePdf.numPages}p queued)`
                      : `Add more answer pages (${studentPages.length})`
                    : "Upload Answer Sheet"}
                </button>

                {sPrepMessage ? (
                  <p className="mt-2 text-[12px] text-ink-muted">{sPrepMessage}</p>
                ) : null}

                {pendingLargePdf ? (
                  <div className="mt-3 flex items-center justify-between rounded-[2px] border border-hairline bg-paper px-3 py-2 text-[12px]">
                    <span className="truncate font-medium text-ink">
                      {pendingLargePdf.file.name}{" "}
                      <span className="font-mono text-ink-muted tabular-nums">
                        ({pendingLargePdf.numPages}p)
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setPendingLargePdf(null)}
                      className="ml-2 text-red-pen hover:underline"
                    >
                      Remove
                    </button>
                  </div>
                ) : studentPages.length > 0 ? (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {studentPages.map((p, idx) => (
                      <div
                        key={p.id}
                        className="flex flex-col gap-1 rounded-[2px] border border-hairline bg-well p-1"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={p.previewUrl}
                          alt={`Student page ${idx + 1}`}
                          className="h-20 w-[60px] bg-surface object-contain"
                        />
                        <div className="flex items-center justify-between font-mono text-[10px] text-ink-muted">
                          <span>p.{idx + 1}</span>
                          <div className="flex items-center gap-0.5">
                            <button
                              type="button"
                              aria-label="Rotate page"
                              onClick={() => void handleRotateStudent(p.id)}
                              className="hover:text-ink"
                            >
                              <ArrowClockwise size={11} />
                            </button>
                            <button
                              type="button"
                              aria-label="Remove page"
                              onClick={() =>
                                setStudentPages((prev) => {
                                  URL.revokeObjectURL(p.previewUrl);
                                  return prev.filter((item) => item.id !== p.id);
                                })
                              }
                              className="hover:text-red-pen"
                            >
                              <Trash size={11} />
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
            </div>

            {/* Collapsible Optional Settings */}
            <div className="rounded-sm border border-hairline bg-surface">
              <button
                type="button"
                onClick={() => setShowOptions((v) => !v)}
                className="flex w-full items-center justify-between px-4 py-2.5 text-[12px] font-medium text-ink-muted hover:text-ink"
              >
                <span className="inline-flex items-center gap-1.5">
                  {showOptions ? <CaretDown size={13} /> : <CaretRight size={13} />}
                  Optional settings (answer key, subject, marks, scan enhance)
                </span>
                <span className="font-mono text-[11px]">
                  {usePreprocessing ? "IJSREM pre-processing ON" : "Standard"}
                </span>
              </button>

              {showOptions ? (
                <div className="grid grid-cols-1 gap-3 border-t border-hairline p-4 sm:grid-cols-12">
                  <label className="flex flex-col gap-1 sm:col-span-12">
                    <span className="text-[11px] font-medium uppercase tracking-wide text-ink-muted">
                      Official Answer Key / Rubric (optional)
                    </span>
                    <textarea
                      rows={2}
                      value={answerKeyText}
                      onChange={(e) => setAnswerKeyText(e.target.value)}
                      placeholder="Paste expected points, formulas, or mark split..."
                      className="rounded-sm border border-hairline bg-paper p-2.5 text-[12px] text-ink"
                    />
                  </label>
                  <label className="flex flex-col gap-1 sm:col-span-5">
                    <span className="text-[12px] font-medium text-ink-muted">Subject</span>
                    <input
                      value={subject}
                      onChange={(e) => setSubject(e.target.value)}
                      placeholder="Auto-detect from sheet"
                      className="h-9 rounded-sm border border-hairline bg-paper px-3 text-[13px] text-ink"
                    />
                  </label>
                  <label className="flex flex-col gap-1 sm:col-span-3">
                    <span className="text-[12px] font-medium text-ink-muted">Marks / question</span>
                    <select
                      value={maxMarks}
                      onChange={(e) => setMaxMarks(e.target.value)}
                      className="h-9 rounded-sm border border-hairline bg-paper px-2 font-mono text-[13px] text-ink tabular-nums"
                    >
                      <option value="">From Question Paper</option>
                      <option value="5">5 marks</option>
                      <option value="10">10 marks</option>
                      <option value="15">15 marks</option>
                      <option value="20">20 marks</option>
                    </select>
                  </label>
                  <label className="flex flex-col gap-1 sm:col-span-4">
                    <span className="text-[12px] font-medium text-ink-muted">Strictness note</span>
                    <input
                      value={questionHint}
                      onChange={(e) => setQuestionHint(e.target.value)}
                      placeholder="e.g. Deduct 0.5 for missing units"
                      className="h-9 rounded-sm border border-hairline bg-paper px-3 text-[13px] text-ink"
                    />
                  </label>
                  <label className="flex items-center gap-2 text-[12px] text-ink sm:col-span-12">
                    <input
                      type="checkbox"
                      checked={usePreprocessing}
                      onChange={(e) => setUsePreprocessing(e.target.checked)}
                      className="accent-[#b3261e]"
                    />
                    <span>
                      <strong>IJSREM Pre-processing:</strong> Grayscale luminance, shadow thresholding &amp; soft binarization before OCR
                    </span>
                  </label>
                </div>
              ) : null}
            </div>

            {error ? (
              <ErrorBanner
                title="Cannot evaluate yet"
                message={error}
                onRetry={canEvaluate ? () => void handleAnalyze() : undefined}
              />
            ) : null}

            {/* Readiness checklist + Single Bold CTA */}
            <div className="flex flex-col gap-2.5">
              <div className="flex flex-wrap items-center justify-center gap-4 text-[12px]">
                <span
                  className={`inline-flex items-center gap-1.5 font-medium ${
                    hasQuestionPaper ? "text-approved" : "text-ink-muted"
                  }`}
                >
                  {hasQuestionPaper ? (
                    <CheckCircle size={15} weight="fill" />
                  ) : (
                    <span className="h-3.5 w-3.5 rounded-full border border-ink-muted" />
                  )}
                  Question Paper {hasQuestionPaper ? "ready" : "required"}
                </span>
                <span
                  className={`inline-flex items-center gap-1.5 font-medium ${
                    hasStudentSheet ? "text-approved" : "text-ink-muted"
                  }`}
                >
                  {hasStudentSheet ? (
                    <CheckCircle size={15} weight="fill" />
                  ) : (
                    <span className="h-3.5 w-3.5 rounded-full border border-ink-muted" />
                  )}
                  Student Answer Sheet {hasStudentSheet ? "ready" : "required"}
                </span>
              </div>

              <button
                type="button"
                onClick={() => void handleAnalyze()}
                disabled={!canEvaluate}
                className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-[2px] bg-ink text-[15px] font-medium text-surface transition-colors hover:bg-red-pen disabled:cursor-not-allowed disabled:opacity-40"
              >
                {analyzing ? (
                  <>
                    <CircleNotch size={18} className="animate-spin" />
                    {batchProgress
                      ? `Evaluating pages ${batchProgress.donePages}/${batchProgress.totalPages} (Batch ${batchProgress.batchNo}/${batchProgress.totalBatches})…`
                      : "Evaluating against Question Paper…"}
                  </>
                ) : (
                  <>
                    {hasQuestionPaper && hasStudentSheet
                      ? "Evaluate Paper Now"
                      : "Upload both Question Paper & Answer Sheet to evaluate"}
                    <ArrowRight size={16} />
                  </>
                )}
              </button>
            </div>

            {analyzing ? (
              <div
                aria-live="polite"
                className="rounded-sm border border-hairline bg-surface p-5"
              >
                <p className="mb-3 font-mono text-[11px] font-semibold uppercase tracking-wider text-red-pen">
                  Ground-truth Gemini Vision pipeline running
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
                        <span
                          className={
                            active
                              ? "font-medium text-ink"
                              : done
                                ? "text-ink-muted"
                                : "text-ink-muted/60"
                          }
                        >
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
          /* PORTRAIT GRADED RESULT SHEET */
          <article className="print-sheet flex flex-col gap-6">
            <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-sm border border-approved/40 bg-surface px-4 py-2.5 text-[13px] text-approved">
              <span className="flex items-center gap-2">
                <ShieldCheck size={16} weight="bold" />
                <strong>Live Gemini Vision Evaluation</strong> ·{" "}
                <span className="font-mono text-[12px]">{result.model_used}</span>
                {result.question_paper_used ? " · Checked against Question Paper" : ""}
              </span>
              <span className="font-mono text-[11px] text-ink-muted tabular-nums">
                {(result.latency_ms / 1000).toFixed(1)}s
              </span>
            </div>

            <header className="rounded-sm border border-ink bg-surface p-6">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-red-pen">
                    Parakh Evaluation Sheet
                  </span>
                  <h2 className="mt-1 font-serif text-[28px] font-medium leading-tight text-ink">
                    {result.detected_subject}
                  </h2>
                  {result.student_name_detected || result.student_roll_detected ? (
                    <p className="mt-0.5 text-[13px] text-ink-muted">
                      Student:{" "}
                      <strong className="text-ink">
                        {result.student_name_detected ?? "Unnamed"}
                      </strong>
                      {result.student_roll_detected ? (
                        <span className="font-mono"> ({result.student_roll_detected})</span>
                      ) : null}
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

              <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-hairline pt-3 font-mono text-[11px] tabular-nums">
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

              {result.flags_summary.length > 0 ? (
                <div className="mt-3 flex flex-wrap gap-2">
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

            {studentPages.length > 0 ? (
              <section className="no-print overflow-hidden rounded-sm border border-hairline bg-well">
                <div className="flex items-center justify-between border-b border-hairline bg-surface px-4 py-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
                      Student scan
                    </span>
                    <div className="flex gap-1">
                      {studentPages.map((p, idx) => (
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
                    src={studentPages[activePreviewPage]?.previewUrl}
                    alt={`Uploaded student page ${activePreviewPage + 1}`}
                    onClick={() => setZoomed((z) => !z)}
                    className={`cursor-zoom-in border border-hairline bg-surface transition-all ${
                      zoomed ? "w-[160%] max-w-none cursor-zoom-out" : "max-h-[480px] w-auto"
                    }`}
                  />
                </div>
              </section>
            ) : null}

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
                          Cosine:{" "}
                          <strong className="font-mono text-ink tabular-nums">
                            {q.semantic_similarity_pct}%
                          </strong>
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
                    <MarginMark marks={q.awarded_marks} maxMarks={q.max_marks} size="md" />
                  </div>

                  {/* Student Transcript */}
                  <div className="mt-4">
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <h4 className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                        Student answer (verbatim OCR)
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
                            Re-runs only the fast text-grading pass.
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
                          : "Unanswered — no written response found for this question."}
                      </div>
                    )}
                  </div>

                  {/* Rubric Breakdown */}
                  <div className="mt-4">
                    <div className="mb-2 flex items-center justify-between">
                      <h4 className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                        Rubric breakdown &amp; quoted evidence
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
                              {full ? <Check size={15} weight="bold" /> : <X size={15} weight="bold" />}
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-baseline justify-between gap-2">
                                <span className="text-ink">{item.criterion}</span>
                                <div className="flex shrink-0 items-center gap-1.5">
                                  <button
                                    type="button"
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
                                  No supporting evidence quoted from transcript.
                                </span>
                              )}
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </div>

                  {/* Keywords */}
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

                  {/* Model Answer */}
                  <div className="mt-5 rounded-sm border border-approved/35 bg-paper p-4">
                    <h4 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-approved">
                      Accurate model answer (full marks reference)
                    </h4>
                    <p className="text-[13px] leading-relaxed text-ink">{q.accurate_answer}</p>
                  </div>

                  {/* Explanation */}
                  <div className="mt-4">
                    <h4 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                      In-depth examiner explanation
                    </h4>
                    <p className="text-[13px] leading-relaxed text-ink">{q.detailed_explanation}</p>
                  </div>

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

            <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-sm border border-hairline bg-surface p-4">
              <button
                type="button"
                onClick={handleResetAll}
                className="inline-flex h-9 items-center gap-1.5 rounded-[2px] border border-hairline bg-paper px-4 text-[13px] font-medium text-ink hover:border-ink"
              >
                <ArrowClockwise size={14} /> Evaluate another paper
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
