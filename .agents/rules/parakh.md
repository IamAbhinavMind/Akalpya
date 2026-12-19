# Parakh project rules (always on)

## Source of truth
- Read docs/PRD.md before any task. Cite the section you are implementing.
- If the PRD is silent, choose the simplest option and say so in the commit message.

## Architecture
- TypeScript strict. Next.js App Router. Route handlers in app/api are thin.
- All data shapes live in lib/contracts as zod schemas. Infer types from them. No `any`.
- All DB access goes through lib/repo. Never import the Supabase client elsewhere.
- Gemini is called only from lib/ai, only on the server, only through lib/ai/call.ts.
- Never call Gemini or use the service-role key from client code.
- Every Gemini response is validated with zod. One repair retry, then flag the answer.
- Marks are summed in code (lib/logic/marks.ts), never by the model.
- Business logic (marks, flags, similarity, analytics) is pure functions with Vitest tests.
- Before using the Gemini SDK, read the current official docs page; do not rely on memory.
- Do not add a dependency without a one-line reason in the commit message.

## UI (binding)
- Design concept: paper, ink, teacher's red pen. Tokens only from styles/tokens.css.
- Fonts: Newsreader (headings), Instrument Sans (UI), IBM Plex Mono (numbers), Caveat (margin marks only).
- Hairline 1px borders, radius 2-4px, no shadows beyond a single subtle one on dialogs.
- Never: gradients, glassmorphism, emoji as icons, hero sections, lorem ipsum, placeholder names, default component-kit styling, centered-everything layouts.
- Every screen has designed empty, loading (shaped skeletons), error and partial states.
- Copy is plain and specific. Buttons are verbs.
- Keyboard accessible with visible focus. Marks use the circled red MarginMark.

## Process
- After any UI change, open the app in the browser tool, click through the screen, and capture a screenshot.
- Run typecheck, lint and tests before saying a task is done.
- Small commits with conventional messages. Never rewrite, squash or backdate history. Never force-push.
- Never read, print or commit .env files or real student scans.
