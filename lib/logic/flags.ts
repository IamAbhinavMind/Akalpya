import type { Flag, ReviewAnswerItem, StoredFlag } from "@/lib/contracts";

export interface FlagThresholds {
  confidence: number;
  legibility: number;
  illegibleTokenLimit: number;
}

export const DEFAULT_FLAG_THRESHOLDS: FlagThresholds = {
  confidence: 0.65,
  legibility: 0.6,
  illegibleTokenLimit: 3,
};

export function countIllegibleTokens(transcript: string): number {
  const matches = transcript.match(/\[illegible\]/gi);
  return matches ? matches.length : 0;
}

export interface ComputeFlagsInput {
  attempted: boolean;
  transcript: string;
  legibility: number | null;
  confidence: number | null;
  gradingFailed: boolean;
  maxMarks: number;
}

/**
 * Computes stored flags per PRD §6.5.
 * Note: `similar` is computed on read, not stored in the answers table.
 */
export function computeFlags(
  input: ComputeFlagsInput,
  thresholds: FlagThresholds = DEFAULT_FLAG_THRESHOLDS,
): StoredFlag[] {
  const flags: StoredFlag[] = [];

  if (!input.attempted && input.maxMarks > 0) {
    flags.push("not_found");
    return flags;
  }

  if (input.gradingFailed) {
    flags.push("grading_failed");
  } else if (
    input.confidence !== null &&
    input.confidence < thresholds.confidence
  ) {
    flags.push("low_confidence");
  }

  const illegibleCount = countIllegibleTokens(input.transcript);
  if (
    (input.legibility !== null && input.legibility < thresholds.legibility) ||
    illegibleCount >= thresholds.illegibleTokenLimit
  ) {
    flags.push("hard_to_read");
  }

  return flags;
}

export function flagDisplayInfo(
  flag: Flag,
  peerName?: string,
): { label: string; reason: string } {
  switch (flag) {
    case "low_confidence":
      return {
        label: "Low confidence",
        reason: "AI unsure about this mark",
      };
    case "hard_to_read":
      return {
        label: "Hard to read",
        reason: "Handwriting hard to read. Check the transcript against the scan.",
      };
    case "not_found":
      return {
        label: "Not found",
        reason: "No answer found. Confirm it is blank.",
      };
    case "grading_failed":
      return {
        label: "Grading failed",
        reason: "Could not grade. Mark manually.",
      };
    case "similar":
      return {
        label: peerName ? `Similar to ${peerName}` : "Similar answer",
        reason: "Similar answers, review",
      };
  }
}

/**
 * Review queue order (PRD §6.5):
 * Flagged first, then lowest confidence, then student and question order.
 */
export function sortReviewQueue(items: ReviewAnswerItem[]): ReviewAnswerItem[] {
  return [...items].sort((a, b) => {
    const aFlagged = a.flags.length > 0 ? 0 : 1;
    const bFlagged = b.flags.length > 0 ? 0 : 1;
    if (aFlagged !== bFlagged) return aFlagged - bFlagged;

    const aConf = a.confidence ?? -1;
    const bConf = b.confidence ?? -1;
    if (aConf !== bConf) return aConf - bConf;

    const studentCmp = a.student_roll_no.localeCompare(b.student_roll_no);
    if (studentCmp !== 0) return studentCmp;

    return a.question_number - b.question_number;
  });
}
