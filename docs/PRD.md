# Parakh (परख) — Handwritten Answer Evaluation

**PRD v2** · GEC Gopalganj 24 Hours Hackathon · Problem Statement 4 · Supersedes v1
Demo: Dec 20, 2:30 PM. Single source of truth for product, frontend, backend, AI contracts, design and build order.

---

## 1. Product

### 1.1 Problem
Teachers in schools and colleges spend days grading handwritten, descriptive answers. Marking is slow, inconsistent between the first script and the sixtieth, and gives students almost no feedback. Existing OCR tools read printed text; they do not grade.

### 1.2 What Parakh does
A teacher uploads photos or PDFs of answer sheets. Parakh transcribes each handwritten answer, grades it against the teacher's rubric, shows exactly why each mark was given, flags answers it is unsure about, and lets the teacher correct and approve everything in a fast review screen. Afterwards it shows class analytics, flags suspiciously similar answers, and produces a one-page learning-gap report per student.

### 1.3 Principles
- **Teacher in control:** AI marks are suggestions. Nothing is final until a teacher approves it. The AI mark is always kept next to the final mark.
- **Show your work:** Every mark comes with the rubric points covered or missed, evidence quoted from the transcript, and a two-sentence reason.
- **Fail loudly, not silently:** Uncertain or unreadable answers are flagged and sorted to the top. One bad answer never breaks a batch.
- **Look like a teacher's tool:** Paper, ink, red pen. Dense and calm, not a template.

### 1.4 Non-goals
Authentication and accounts, multi-teacher collaboration, LMS integration, mathematical-proof grading, diagram grading beyond a text description, dark mode, mobile review screen, native apps, payments.

---

## 2. Core flow
1. Teacher creates an exam: questions, topics, max marks, model answers, rubric points.
2. Teacher adds students (name, roll number) and attaches their sheet photos or a PDF. Browser normalizes pages before upload.
3. "Process all" runs a queue: `queued → transcribing → grading → ready`.
4. Teacher opens Review. Flagged answers come first. Look at scan, read/fix transcript, re-grade if needed, adjust marks, approve.
5. Teacher opens Insights: score distribution, per-question averages, weak topics, similar-answer pairs.
6. Teacher opens a student's report and prints it to PDF.

---

## 3. Scope

### Must
1. Create exam: questions, topic, model answer, rubric, max marks.
2. Upload answer-sheet photos or PDFs for several students.
3. Gemini vision transcribes and grades; schema-validated JSON with marks, reasoning, missing points, confidence.
4. Split-pane review: scan on one side, transcript and marks on the other; edit and approve; low-confidence answers flagged.
5. Repeated-answer detection using embeddings and cosine similarity.
6. Class analytics: per-question averages, weak topics, score distribution.
7. One-page student report as printable PDF with learning gaps.

### Should
Draft rubric from model answer; rotate and reorder pages in the upload UI; side-by-side compare dialog for similar answers; `scripts/eval.ts`; GitHub Actions CI.

### Could
Most-missed-points list under weak topics; DEMO_MODE offline replay; keyboard shortcut overlay; CSV export of marks.

---

## 4. Architecture
Single TypeScript codebase (Next.js App Router + strict TS), Tailwind CSS with custom tokens, Radix UI primitives, TanStack Query, React Hook Form + zod, Supabase Postgres + Storage, Gemini API via `@google/genai`, Vitest, GitHub Actions.

- `lib/contracts`: zod schemas and inferred types (no `any`).
- `lib/repo`: repository interface + `memory.ts` (DEMO_MODE/fixtures) + `supabase.ts`.
- `lib/ai`: Gemini SDK wrapper (`gemini.ts`), resilient call wrapper (`call.ts`), versioned prompts, `transcribe.ts`, `grade.ts`, `embed.ts`, `report.ts`, `rubric.ts`.
- `lib/logic`: pure functions (`marks.ts`, `flags.ts`, `similarity.ts`, `analytics.ts`) with Vitest tests.
- `app/api`: thin route handlers.
- `components` and `app/(app)`: UI following §7.7.

---

## 5. Data & Security
Tables: `exams`, `questions`, `students`, `pages`, `answers`, `reports`, `ai_runs`. See `supabase/migrations/0001_init.sql`.
Private storage bucket `scans`, path `{exam_id}/{student_id}/{page_no}.jpg`.
Optional shared passcode via `APP_PASSCODE` cookie guard in middleware.
In-memory rate limiting (10/min/IP) on `/api/students/:id/process` and `/api/answers/:id/regrade`.

---

## 6. Backend Specification
- Error envelope: `{ "error": { "code": string, "message": string, "hint": string } }`.
- Endpoints:
  - `GET /api/exams`, `POST /api/exams`, `GET /api/exams/:id`
  - `POST /api/rubric/draft`
  - `POST /api/students`, `POST /api/uploads/sign`
  - `POST /api/students/:id/process`, `GET /api/students/:id/status`
  - `GET /api/exams/:id/review`
  - `PATCH /api/answers/:id`, `POST /api/answers/:id/regrade`
  - `GET /api/exams/:id/similarity`, `GET /api/exams/:id/insights`
  - `POST /api/students/:id/report`, `GET /api/students/:id/report`
- Gemini calls wrapped in `lib/ai/call.ts` with timeout, retry on 429/503, zod validation, 1 repair retry, `ai_runs` logging, and `p-limit(3)`.
- Flags: `low_confidence`, `hard_to_read`, `not_found`, `grading_failed`, `similar` (computed on read).
- Similarity: cosine over embeddings for answers ≥ 25 words, threshold 0.92, returning each student's similarity to the model answer.
- Analytics: effective mark = `marks_final ?? marks_ai`. Weak topic = avg < class avg - 10 or among lowest two. `most_missed` excludes `overridden = true`.
- Report: cached by `marks_hash`.

---

## 7. Frontend Specification
Routes: `/`, `/exams`, `/exams/new`, `/exams/[examId]/sheets`, `/exams/[examId]/review`, `/exams/[examId]/insights`, `/exams/[examId]/reports`, `/report/[studentId]`.

Design tokens (`styles/tokens.css`):
- paper `#F6F3EC`, surface `#FBFAF6`, well `#ECE7DA`, ink `#1B1A17`, ink-muted `#6B675E`, hairline `#DDD8CB`, red-pen `#B3261E`, approved `#2F6B3F`.
- Fonts: Newsreader (headings & wordmark), Instrument Sans (UI), IBM Plex Mono (tabular numbers), Caveat (margin marks only).
- 1 px hairline borders, 2–4 px radius, strict 4/8 px spacing, no gradients, no glassmorphism, no emoji icons.
- Keyboard shortcuts on Review: `J`/`K`, `A`, `E`, `R`, `[`/`]`, `?`.
- Report page: A4 printable, `@page { size: A4; margin: 14mm }`.

---

## 8. Acceptance Checklist
- Create exam with 5+ questions; rubric marks must sum to max marks.
- Upload sheets (images, HEIC, PDF) for 3+ students.
- Schema-validated transcription, rubric grading, evidence, reasoning, confidence.
- Forced malformed model response flagged `grading_failed`.
- Messy sheet flagged `hard_to_read` and sorted first.
- Keyboard-driven edit transcript, re-grade, change marks, approve.
- Similar pair detected with model-answer similarity shown.
- Insights show averages, weak topics, score distribution from effective marks.
- Printable one-page A4 report.
- `DEMO_MODE=1` works offline with fixture repo.
- `scripts/eval.ts`, CI workflow, README with architecture diagram.
