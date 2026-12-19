# Milestone Workflow

1. Run `npm run typecheck`, `npm run lint`, `npm test`, and `npm run build`.
2. Fix any failures before proceeding.
3. Stage changed files (`git status` first to verify no `.env`, secrets, or real scans are included).
4. Commit with a conventional message naming the PRD section (e.g., `feat(ui): review screen with scan viewer and flags (PRD §7.4)`).
5. Report the commit hash and the checkpoint it satisfies.
