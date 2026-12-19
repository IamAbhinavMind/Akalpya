"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowRight,
  Check,
  Copy,
  FilePdf,
  Keyboard,
  ShieldCheck,
  UploadSimple,
  Warning,
  WarningCircle,
  Waves,
  X,
} from "@phosphor-icons/react";
import { MarginMark, Kbd } from "@/components/ui/primitives";

type DemoTab = "ripple" | "messy" | "similarity";

const WORKFLOW_STEPS = [
  {
    id: "upload",
    num: "01",
    title: "Upload & normalize",
    summary: "Photos, HEIC, or multi-page PDFs prepared right in the browser.",
    detail:
      "Pages are EXIF-corrected, resized to ~2000 px JPEGs, rotated, and uploaded straight to private Supabase Storage via signed URLs — never hitting API body limits.",
    metric: "15 pages / student max · JPG, PNG, HEIC, PDF",
  },
  {
    id: "pipeline",
    num: "02",
    title: "Two-pass transcribe & grade",
    summary: "Vision reads exact handwriting first; a separate text pass scores the rubric.",
    detail:
      "Separating transcription from grading lets teachers fix a misread word and re-run only the fast text pass. Every response is Zod-validated, retried safely, and marks are summed in code — never by the model.",
    metric: "Schema-validated JSON · 1 repair retry · ai_runs log",
  },
  {
    id: "review",
    num: "03",
    title: "Review & Rubric Ripple",
    summary: "Flagged answers rise to the top inside a keyboard-driven split-pane desk.",
    detail:
      "Zoom the scan on the left, read highlighted [illegible] words and quoted evidence on the right, adjust marks in 0.5 steps, and click Ripple to sync a partial-credit decision across every similar script in the class.",
    metric: "J / K navigate · A approve · E edit · R re-grade",
  },
  {
    id: "insights",
    num: "04",
    title: "Insights & A4 reports",
    summary: "Class analytics, fair similarity checks, and one-page printable student feedback.",
    detail:
      "Track score distribution, weak topics, and most-missed rubric criteria from effective marks. Export CSVs or print clean A4 learning-gap reports with specific next steps for every student.",
    metric: "A4 print stylesheet · Cached by marks hash",
  },
] as const;

const MINI_TOPICS = [
  { name: "Nitrogen Cycle", pct: 58, weak: true },
  { name: "Photosynthesis", pct: 67, weak: true },
  { name: "Enzymes", pct: 78, weak: false },
  { name: "Cell Division", pct: 80, weak: false },
  { name: "Osmosis", pct: 80, weak: false },
];

export function InteractiveLanding() {
  const [activeDemo, setActiveDemo] = React.useState<DemoTab>("ripple");
  const [rippleApplied, setRippleApplied] = React.useState(false);
  const [activeStep, setActiveStep] = React.useState<string>("review");

  const selectedStep =
    WORKFLOW_STEPS.find((s) => s.id === activeStep) ?? WORKFLOW_STEPS[2];

  const rohanMark = rippleApplied ? 5 : 4.5;

  return (
    <div className="min-h-screen bg-paper text-ink">
      {/* Top editorial nav */}
      <header className="sticky top-0 z-30 border-b border-hairline bg-surface">
        <div className="mx-auto flex h-14 max-w-[1280px] items-center justify-between px-6">
          <Link href="/" className="flex items-baseline gap-2 text-ink no-underline">
            <span className="font-serif text-[23px] font-semibold tracking-tight">
              Parakh
            </span>
            <span className="font-serif text-[17px] text-red-pen">परख</span>
          </Link>

          <nav aria-label="Landing sections" className="hidden items-center gap-7 text-[13px] font-medium text-ink-muted md:flex">
            <a href="#workflow" className="transition-colors hover:text-ink">
              How it works
            </a>
            <a href="#ripple" className="transition-colors hover:text-ink">
              Rubric Ripple
            </a>
            <a href="#features" className="transition-colors hover:text-ink">
              Features
            </a>
          </nav>

          <div className="flex items-center gap-2.5">
            <Link
              href="/exams"
              className="hidden h-8 items-center rounded-[2px] border border-hairline bg-paper px-3 text-[13px] font-medium text-ink transition-colors hover:border-ink sm:inline-flex"
            >
              Try demo
            </Link>
            <Link
              href="/login"
              className="inline-flex h-8 items-center gap-1.5 rounded-[2px] bg-ink px-3.5 text-[13px] font-medium text-surface transition-colors hover:bg-red-pen"
            >
              Faculty sign in <ArrowRight size={13} />
            </Link>
          </div>
        </div>
      </header>

      <main>
        {/* HERO — Split editorial hook + live interactive desk preview */}
        <section className="border-b border-hairline">
          <div className="mx-auto grid max-w-[1280px] grid-cols-1 gap-10 px-6 py-14 lg:grid-cols-12 lg:items-center lg:gap-12 lg:py-20">
            {/* Hook copy */}
            <div className="lg:col-span-5">
              <p className="inline-flex items-center gap-2 rounded-[2px] border border-red-pen/30 bg-warn px-2.5 py-1 font-mono text-[11px] font-medium uppercase tracking-wider text-red-pen">
                <span>Handwritten exam evaluation</span>
              </p>

              <h1 className="mt-5 font-serif text-[40px] font-medium leading-[1.1] tracking-tight text-ink sm:text-[48px]">
                Grade 60 handwritten scripts in an evening — with every mark accounted for.
              </h1>

              <p className="mt-5 max-w-lg text-[16px] leading-[1.55] text-ink-muted">
                Parakh transcribes messy answer sheets, scores each rubric point with quoted evidence, flags uncertain handwriting first, and lets professors{" "}
                <strong className="font-medium text-ink">ripple one correction</strong> across an entire class.
              </p>

              <div className="mt-7 flex flex-wrap items-center gap-3">
                <Link
                  href="/login"
                  className="inline-flex h-10 items-center gap-2 rounded-[2px] bg-ink px-5 text-[14px] font-medium text-surface transition-colors hover:bg-red-pen"
                >
                  Faculty sign in <ArrowRight size={15} />
                </Link>
                <Link
                  href="/exams"
                  className="inline-flex h-10 items-center gap-2 rounded-[2px] border border-hairline bg-surface px-5 text-[14px] font-medium text-ink transition-colors hover:border-ink"
                >
                  Explore demo exam
                </Link>
              </div>

              <div className="mt-8 grid grid-cols-2 gap-x-6 gap-y-3 border-t border-hairline pt-6 text-[13px] text-ink-muted">
                <div className="flex items-center gap-2">
                  <Check size={14} weight="bold" className="shrink-0 text-red-pen" />
                  <span>Marks summed in code, not AI</span>
                </div>
                <div className="flex items-center gap-2">
                  <Check size={14} weight="bold" className="shrink-0 text-red-pen" />
                  <span>Teacher approves every final mark</span>
                </div>
                <div className="flex items-center gap-2">
                  <Check size={14} weight="bold" className="shrink-0 text-red-pen" />
                  <span>Supabase Auth &amp; faculty RLS</span>
                </div>
                <div className="flex items-center gap-2">
                  <Check size={14} weight="bold" className="shrink-0 text-red-pen" />
                  <span>Printable A4 student reports</span>
                </div>
              </div>
            </div>

            {/* Interactive Desk Sandbox */}
            <div className="lg:col-span-7">
              <div className="overflow-hidden rounded-sm border border-hairline bg-surface">
                {/* Tab switcher */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline bg-paper px-4 py-2.5">
                  <div role="tablist" aria-label="Interactive grading previews" className="flex items-center gap-1">
                    {(
                      [
                        { id: "ripple", label: "Rubric Ripple" },
                        { id: "messy", label: "Messy script flag" },
                        { id: "similarity", label: "Fair similarity" },
                      ] as const
                    ).map((t) => (
                      <button
                        key={t.id}
                        role="tab"
                        aria-selected={activeDemo === t.id}
                        type="button"
                        onClick={() => setActiveDemo(t.id)}
                        className={`rounded-[2px] px-2.5 py-1 text-[12px] font-medium transition-colors ${
                          activeDemo === t.id
                            ? "border border-hairline bg-surface text-ink"
                            : "border border-transparent text-ink-muted hover:text-ink"
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                  <span className="font-mono text-[11px] text-ink-muted">
                    Interactive preview · Biology XII
                  </span>
                </div>

                {/* Live desk body */}
                <div className="min-h-[372px] p-5 sm:p-6">
                  {activeDemo === "ripple" ? (
                    <div className="flex flex-col gap-4">
                      <div className="flex items-start justify-between gap-4 border-b border-hairline pb-4">
                        <div>
                          <span className="font-mono text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
                            Q3 · Enzymes · Rohan Kumar (24CS02)
                          </span>
                          <p className="mt-1 text-[14px] font-medium text-ink">
                            What are enzymes? Explain substrate binding and denaturation.
                          </p>
                        </div>
                        <MarginMark marks={rohanMark} maxMarks={5} size="md" />
                      </div>

                      <div className="rounded-sm border border-hairline bg-paper p-3.5 text-[13px] leading-relaxed text-ink">
                        “Enzymes are biological catalysts composed of proteins that accelerate cellular reactions by{" "}
                        <span className="border-b border-red-pen/60 bg-warn px-0.5">
                          dropping the activation energy barrier
                        </span>
                        . Substrates lock into the specific active site, and extreme heat or pH unfolds the protein permanently causing denaturation.”
                      </div>

                      <div className="flex flex-col gap-2 text-[13px]">
                        <div className="flex items-center justify-between border-b border-hairline/70 pb-2">
                          <span className="flex items-center gap-2">
                            <Check size={14} weight="bold" className="text-red-pen" />
                            <span>Defines enzymes as protein catalysts</span>
                          </span>
                          <span className="font-mono text-[12px] text-ink-muted tabular-nums">1/1</span>
                        </div>
                        <div className="flex items-center justify-between gap-3 rounded-[2px] border border-red-pen/30 bg-warn px-2.5 py-2">
                          <span className="flex items-center gap-2 font-medium text-ink">
                            {rippleApplied ? (
                              <Check size={14} weight="bold" className="text-approved" />
                            ) : (
                              <X size={14} weight="bold" className="text-red-pen" />
                            )}
                            <span>Lowers activation energy (accept alternate phrasing?)</span>
                          </span>
                          <div className="flex shrink-0 items-center gap-2">
                            <span className="font-mono text-[12px] font-semibold text-red-pen tabular-nums">
                              {rippleApplied ? "1.5/1.5" : "1/1.5"}
                            </span>
                            <button
                              type="button"
                              onClick={() => setRippleApplied((v) => !v)}
                              className={`inline-flex items-center gap-1 rounded-[2px] border px-2 py-0.5 text-[11px] font-medium transition-colors ${
                                rippleApplied
                                  ? "border-approved bg-surface text-approved hover:border-ink"
                                  : "border-red-pen bg-red-pen text-surface hover:bg-ink hover:border-ink"
                              }`}
                            >
                              <Waves size={11} />
                              {rippleApplied ? "Reset" : "Ripple +0.5"}
                            </button>
                          </div>
                        </div>
                      </div>

                      <div
                        aria-live="polite"
                        className={`flex flex-wrap items-center justify-between gap-2 rounded-sm border px-3 py-2 text-[12px] transition-colors ${
                          rippleApplied
                            ? "border-approved/40 bg-paper text-approved"
                            : "border-hairline bg-paper text-ink-muted"
                        }`}
                      >
                        {rippleApplied ? (
                          <>
                            <span className="font-medium">
                              Calibrated across 3 matching scripts (Rohan, Kabir, Priya) · Approved scripts left opt-in.
                            </span>
                            <span className="font-mono font-semibold tabular-nums">
                              Consistency 100%
                            </span>
                          </>
                        ) : (
                          <>
                            <span>
                              Click <strong>Ripple +0.5</strong> to see how one faculty decision updates every matching script fairly.
                            </span>
                            <span className="font-mono tabular-nums">3 peers matched</span>
                          </>
                        )}
                      </div>
                    </div>
                  ) : activeDemo === "messy" ? (
                    <div className="flex flex-col gap-4">
                      <div className="flex items-start justify-between gap-4 border-b border-hairline pb-4">
                        <div>
                          <span className="font-mono text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
                            Q1 · Photosynthesis · Vikram Patel (24CS04)
                          </span>
                          <div className="mt-2 flex flex-wrap gap-2">
                            <span className="inline-flex items-center gap-1 rounded-[2px] border border-red-pen/30 bg-warn px-2 py-0.5 text-[12px] font-medium text-red-pen">
                              <Warning size={13} /> Hard to read
                            </span>
                            <span className="inline-flex items-center gap-1 rounded-[2px] border border-red-pen/30 bg-warn px-2 py-0.5 text-[12px] font-medium text-red-pen">
                              <WarningCircle size={13} /> Low confidence (44%)
                            </span>
                          </div>
                        </div>
                        <MarginMark marks={1.5} maxMarks={5} size="md" />
                      </div>

                      <div className="rounded-sm border border-hairline bg-paper p-3.5 text-[13px] leading-relaxed text-ink">
                        Photosynthesis makes food in leaf using sun and green{" "}
                        <mark className="rounded-[2px] border border-red-pen/30 bg-warn px-1 font-mono text-[12px] text-red-pen">
                          [illegible]
                        </mark>{" "}
                        CO2 + H2O -&gt; sugar{" "}
                        <mark className="rounded-[2px] border border-red-pen/30 bg-warn px-1 font-mono text-[12px] text-red-pen">
                          [illegible]
                        </mark>{" "}
                        light rxn in{" "}
                        <mark className="rounded-[2px] border border-red-pen/30 bg-warn px-1 font-mono text-[12px] text-red-pen">
                          [illegible]
                        </mark>{" "}
                        produces{" "}
                        <mark className="rounded-[2px] border border-red-pen/30 bg-warn px-1 font-mono text-[12px] text-red-pen">
                          [illegible]
                        </mark>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-hairline bg-paper px-3.5 py-2.5 text-[12px] text-ink-muted">
                        <span>
                          Uncertain scripts are never silently guessed — they sort first so teachers fix the word and re-grade only the text pass.
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Kbd>E</Kbd> edit <Kbd>R</Kbd> re-grade
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-col gap-4">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline pb-3">
                        <div className="flex items-center gap-2 text-red-pen">
                          <Copy size={15} />
                          <span className="text-[13px] font-semibold">
                            Similar answers, review — Q3 Enzymes
                          </span>
                        </div>
                        <span className="font-mono text-[12px] font-semibold text-red-pen tabular-nums">
                          Pair similarity: 100%
                        </span>
                      </div>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div className="rounded-sm border border-hairline bg-paper p-3 text-[12px]">
                          <div className="mb-1.5 flex items-center justify-between border-b border-hairline pb-1.5">
                            <span className="font-semibold text-ink">Rohan Kumar (24CS02)</span>
                            <span className="font-mono text-ink-muted tabular-nums">vs model: 62%</span>
                          </div>
                          <p className="leading-relaxed text-ink-muted">
                            “Enzymes are biological catalysts composed of proteins that accelerate cellular reactions by dropping the activation energy barrier…”
                          </p>
                        </div>
                        <div className="rounded-sm border border-hairline bg-paper p-3 text-[12px]">
                          <div className="mb-1.5 flex items-center justify-between border-b border-hairline pb-1.5">
                            <span className="font-semibold text-ink">Kabir Singh (24CS06)</span>
                            <span className="font-mono text-ink-muted tabular-nums">vs model: 62%</span>
                          </div>
                          <p className="leading-relaxed text-ink-muted">
                            “Enzymes are biological catalysts composed of proteins that accelerate cellular reactions by dropping the activation energy barrier…”
                          </p>
                        </div>
                      </div>

                      <p className="text-[12px] text-ink-muted">
                        Two students who memorized the textbook both resemble the model answer — Parakh always displays model-answer similarity beside the pair so teachers never make false accusations.
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Interactive 4-Step Pipeline */}
        <section id="workflow" className="border-b border-hairline bg-surface">
          <div className="mx-auto max-w-[1280px] px-6 py-16">
            <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-red-pen">
                  How Parakh works
                </p>
                <h2 className="mt-1 font-serif text-[32px] font-medium leading-tight text-ink">
                  From phone photo to A4 learning-gap report.
                </h2>
              </div>
              <p className="max-w-sm text-[13px] text-ink-muted">
                Click any stage to inspect how data flows through the browser normalizer, Gemini pipeline, and Postgres.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
              <div className="flex flex-col gap-2 lg:col-span-5">
                {WORKFLOW_STEPS.map((step) => {
                  const selected = step.id === selectedStep.id;
                  return (
                    <button
                      key={step.id}
                      type="button"
                      onClick={() => setActiveStep(step.id)}
                      className={`flex items-start gap-3.5 rounded-sm border p-4 text-left transition-colors ${
                        selected
                          ? "border-ink bg-paper"
                          : "border-hairline bg-surface hover:border-ink/40"
                      }`}
                    >
                      <span
                        className={`font-mono text-[13px] font-semibold tabular-nums ${
                          selected ? "text-red-pen" : "text-ink-muted"
                        }`}
                      >
                        {step.num}
                      </span>
                      <div>
                        <p className="text-[14px] font-semibold text-ink">{step.title}</p>
                        <p className="mt-0.5 text-[13px] text-ink-muted">{step.summary}</p>
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-col justify-between rounded-sm border border-hairline bg-paper p-7 lg:col-span-7">
                <div>
                  <span className="font-mono text-[12px] font-semibold text-red-pen tabular-nums">
                    Stage {selectedStep.num}
                  </span>
                  <h3 className="mt-2 font-serif text-[28px] font-medium text-ink">
                    {selectedStep.title}
                  </h3>
                  <p className="mt-3 max-w-xl text-[15px] leading-relaxed text-ink">
                    {selectedStep.detail}
                  </p>
                </div>

                <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-hairline pt-4">
                  <span className="font-mono text-[12px] text-ink-muted">
                    {selectedStep.metric}
                  </span>
                  <Link
                    href="/exams"
                    className="inline-flex items-center gap-1.5 text-[13px] font-medium text-red-pen hover:underline"
                  >
                    See it live <ArrowRight size={13} />
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* USP Spotlight — Rubric Ripple */}
        <section id="ripple" className="border-b border-hairline bg-paper">
          <div className="mx-auto grid max-w-[1280px] grid-cols-1 gap-10 px-6 py-16 lg:grid-cols-12 lg:items-center">
            <div className="lg:col-span-6">
              <div className="inline-flex items-center gap-2 text-red-pen">
                <Waves size={16} weight="bold" />
                <span className="font-mono text-[11px] font-semibold uppercase tracking-wider">
                  Signature USP · Rubric Ripple
                </span>
              </div>
              <h2 className="mt-2 font-serif text-[32px] font-medium leading-tight text-ink">
                Change your mind on script #18. Sync every matching script in one click.
              </h2>
              <p className="mt-3 text-[15px] leading-relaxed text-ink-muted">
                Traditional grading drifts between the first paper and the sixtieth. With{" "}
                <strong className="font-medium text-ink">Rubric Ripple</strong>, adjusting a single rubric point previews every peer script on that question ranked by similarity, shows exact before → after mark deltas, keeps already-approved scripts opt-in, and records an auditable calibration rule.
              </p>
              <div className="mt-6 flex flex-wrap items-center gap-6 border-t border-hairline pt-5">
                <div>
                  <span className="block font-mono text-[26px] font-medium text-ink tabular-nums">
                    100%
                  </span>
                  <span className="text-[12px] text-ink-muted">live consistency tracking</span>
                </div>
                <span className="h-9 w-px bg-hairline" aria-hidden="true" />
                <div>
                  <span className="block font-mono text-[26px] font-medium text-ink tabular-nums">
                    0.5
                  </span>
                  <span className="text-[12px] text-ink-muted">mark calibration step</span>
                </div>
                <span className="h-9 w-px bg-hairline" aria-hidden="true" />
                <div>
                  <span className="block font-mono text-[26px] font-medium text-ink tabular-nums">
                    0
                  </span>
                  <span className="text-[12px] text-ink-muted">silent overwrites</span>
                </div>
              </div>
            </div>

            {/* Mini Topic Chart */}
            <div className="rounded-sm border border-hairline bg-surface p-6 lg:col-span-6">
              <div className="mb-4 flex items-center justify-between border-b border-hairline pb-3">
                <div>
                  <h3 className="font-serif text-[20px] font-medium text-ink">
                    Live weak-topic detection
                  </h3>
                  <p className="text-[12px] text-ink-muted">
                    Recalculated automatically after every Rubric Ripple
                  </p>
                </div>
                <span className="rounded-[2px] border border-red-pen/30 bg-warn px-2 py-0.5 font-mono text-[11px] text-red-pen">
                  Seeded class · 6 scripts
                </span>
              </div>
              <div className="flex flex-col gap-3">
                {MINI_TOPICS.map((topic) => (
                  <div key={topic.name} className="flex items-center gap-3">
                    <span className="w-32 shrink-0 text-[13px] font-medium text-ink">
                      {topic.name}
                    </span>
                    <div className="h-5 flex-1 rounded-[2px] bg-well">
                      <div
                        className={`h-full rounded-[2px] ${
                          topic.weak ? "bg-red-pen" : "bg-ink"
                        }`}
                        style={{ width: `${topic.pct}%` }}
                      />
                    </div>
                    <span
                      className={`w-10 shrink-0 text-right font-mono text-[12px] tabular-nums ${
                        topic.weak ? "font-semibold text-red-pen" : "text-ink-muted"
                      }`}
                    >
                      {topic.pct}%
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Feature Grid — Dense editorial hairlines */}
        <section id="features" className="border-b border-hairline bg-surface">
          <div className="mx-auto max-w-[1280px] px-6 py-16">
            <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-red-pen">
              Built for real classrooms
            </p>
            <h2 className="mt-1 font-serif text-[32px] font-medium text-ink">
              Everything a faculty grader actually needs.
            </h2>

            <div className="mt-8 grid grid-cols-1 border-l border-t border-hairline md:grid-cols-2 lg:grid-cols-3">
              {[
                {
                  icon: UploadSimple,
                  title: "Browser page normalizer",
                  desc: "Handles mobile HEIC photos, multi-page PDFs, EXIF rotation, resize, and manual page reordering before upload.",
                },
                {
                  icon: Keyboard,
                  title: "Keyboard-first review desk",
                  desc: "Approve, advance, edit transcripts, flip scan pages, and re-grade without leaving the home row.",
                },
                {
                  icon: Warning,
                  title: "Honest uncertainty flags",
                  desc: "Low confidence, messy handwriting, blank answers, and grading failures float straight to the top of the queue.",
                },
                {
                  icon: Copy,
                  title: "Model-aware similarity check",
                  desc: "Embedding cosine similarity skips short answers and displays model-answer similarity beside every flagged pair.",
                },
                {
                  icon: FilePdf,
                  title: "One-page A4 student reports",
                  desc: "Print-ready feedback naming specific strengths, up to three learning gaps, and concrete next steps.",
                },
                {
                  icon: ShieldCheck,
                  title: "Supabase faculty auth & RLS",
                  desc: "Dedicated sign-in for professors, lecturers, HODs, and TAs with private scan storage and row-level isolation.",
                },
              ].map((feat) => {
                const Icon = feat.icon;
                return (
                  <div
                    key={feat.title}
                    className="border-b border-r border-hairline p-6 transition-colors hover:bg-paper/60"
                  >
                    <Icon size={20} weight="regular" className="text-red-pen" />
                    <h3 className="mt-3 font-serif text-[19px] font-medium text-ink">
                      {feat.title}
                    </h3>
                    <p className="mt-1.5 text-[13px] leading-relaxed text-ink-muted">
                      {feat.desc}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Bottom CTA */}
        <section className="bg-paper">
          <div className="mx-auto flex max-w-[1280px] flex-col items-start justify-between gap-6 px-6 py-16 md:flex-row md:items-center">
            <div>
              <h2 className="font-serif text-[32px] font-medium leading-tight text-ink">
                See Parakh on a real graded class.
              </h2>
              <p className="mt-1.5 text-[15px] text-ink-muted">
                Sign in with your university email, or launch the seeded Biology exam immediately.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Link
                href="/exams"
                className="inline-flex h-10 items-center rounded-[2px] border border-hairline bg-surface px-5 text-[14px] font-medium text-ink hover:border-ink"
              >
                Open demo workspace
              </Link>
              <Link
                href="/login"
                className="inline-flex h-10 items-center gap-2 rounded-[2px] bg-ink px-5 text-[14px] font-medium text-surface transition-colors hover:bg-red-pen"
              >
                Faculty sign in <ArrowRight size={15} />
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-hairline bg-surface">
        <div className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-3 px-6 py-5 text-[12px] text-ink-muted">
          <div className="flex items-baseline gap-2">
            <span className="font-serif text-[16px] font-semibold text-ink">Parakh</span>
            <span className="font-serif text-[13px] text-red-pen">परख</span>
            <span>· Handwritten Answer Evaluation</span>
          </div>
          <span>GEC Gopalganj Hackathon · Problem Statement 4</span>
        </div>
      </footer>
    </div>
  );
}
