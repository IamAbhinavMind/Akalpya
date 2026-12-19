# Parakh (परख) — Handwritten Answer Evaluation

Parakh helps teachers grade handwritten, descriptive exam scripts transparently. It transcribes each student's answer sheet with Gemini vision, grades against teacher-defined rubric points with quoted evidence, flags uncertain or unreadable scripts first, detects similar answers using embeddings (showing model-answer similarity to avoid false accusations), and generates printable one-page A4 learning-gap reports.

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    UI[Next.js UI]
    NORM[Page normalizer<br/>HEIC→JPEG · PDF→pages · resize · rotate]
  end
  subgraph Vercel
    API[Route handlers]
    PIPE[Pipeline<br/>transcribe → grade → embed]
    ANA[Pure logic<br/>marks · flags · similarity · analytics]
  end
  subgraph Supabase
    DB[(Postgres)]
    ST[(Storage: scans)]
  end
  G[Gemini API]
  UI --> NORM -->|signed upload| ST
  UI -->|JSON| API
  API --> PIPE --> G
  PIPE --> DB
  PIPE -->|download pages| ST
  API --> ANA --> DB
```

## Run locally

```bash
cp .env.example .env.local
npm install
npm run dev
```

By default `DEMO_MODE=1` uses the in-memory repository seeded from `fixtures/demo-seed.json`, so the full review, analytics, similarity compare dialog, and printable A4 report work with zero external keys or network access.

To run against Supabase + Gemini:
1. Run `supabase/migrations/0001_init.sql` and `supabase/migrations/0002_auth_and_usp.sql` in your Supabase project.
2. Fill `GEMINI_API_KEY`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `NEXT_PUBLIC_SUPABASE_URL`, and `NEXT_PUBLIC_SUPABASE_ANON_KEY` in `.env.local`.
3. Optionally enable the Google OAuth provider in Supabase Auth for University SSO.
4. Set `DEMO_MODE=0`.

## Key Features & USP

- **Interactive Landing Page (`/`):** Public editorial preview with clickable **Rubric Ripple**, **Messy script flag**, and **Fair similarity** sandboxes, an interactive 4-step workflow explainer, weak-topic bars, and direct CTAs to Faculty Sign-In (`/login`) and the demo workspace (`/exams`).
- **University Faculty Sign-In (Supabase Auth):** Email/password registration and sign-in (with role, department, and institution stored in `faculty_profiles` + RLS policies), Google OAuth SSO hook, and instant Demo Professor sign-in on `/login` in `DEMO_MODE=1`.
- **USP — Rubric Ripple (Live Calibration & Bulk Re-Sync):** Inspired by Gradescope's answer grouping, when a professor adjusts a rubric criterion on one handwritten script, **Rubric Ripple** previews every peer script on that question ranked by similarity, shows exact before → after mark deltas, applies the calibrated rule in bulk (recalculating marks deterministically in code), logs an auditable calibration rule, and tracks a live **Consistency Score** across the class.

## Scripts

- `npm run dev` — start Next.js dev server
- `npm run typecheck` — strict TypeScript check (`tsc --noEmit`)
- `npm run lint` — ESLint
- `npm test` — Vitest unit tests (`lib/logic/*.test.ts`)
- `npm run build` — production build
- `npm run eval -- teacher_marks.csv` — compute MAE, within-0.5-mark share, flag recall, and teacher edit rate

## Environment variables

See `.env.example`: `GEMINI_API_KEY`, `GEMINI_VISION_MODEL`, `GEMINI_TEXT_MODEL`, `GEMINI_EMBED_MODEL`, `EMBED_DIMENSIONS`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `APP_PASSCODE`, `DEMO_MODE`, `PROMPT_VERSION`, and optional threshold overrides.
