# Design Review Workflow

1. Open every screen in the browser at 1440px wide:
   - `/exams`
   - `/exams/new`
   - `/exams/[examId]/sheets`
   - `/exams/[examId]/review`
   - `/exams/[examId]/insights`
   - `/exams/[examId]/reports`
   - `/report/[studentId]`
2. Capture screenshots and review against PRD §7.7 and `.agents/rules/parakh.md`:
   - Paper, ink, red-pen palette only from `styles/tokens.css`
   - No gradients, glassmorphism, emoji icons, big shadows, or placeholder text
   - Fonts: Newsreader, Instrument Sans, IBM Plex Mono (tabular), Caveat (margin marks only)
   - Hairline 1px borders, 2-4px radius
   - Empty, loading, error, and partial states designed
   - Keyboard shortcuts and focus rings visible
3. List any violations as: `screen | element | rule broken | fix`.
4. Apply the fixes and re-screenshot.
