import type { Answer, EvalMetrics, PacketGroup, PacketPageMeta } from "@/lib/contracts";

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

/**
 * Pure function grouping detected page boundary headers into student packets.
 * Always guarantees every page is assigned in order with no lost pages.
 */
export function groupPagesIntoPackets(pages: PacketPageMeta[]): PacketGroup[] {
  if (pages.length === 0) return [];
  const sorted = [...pages].sort((a, b) => a.page_no - b.page_no);
  const groups: PacketGroup[] = [];

  for (let i = 0; i < sorted.length; i++) {
    const p = sorted[i]!;
    const startNew = i === 0 || p.is_new_student;

    if (startNew) {
      const idx = groups.length + 1;
      groups.push({
        group_id: `pkt-${idx}`,
        name: p.detected_name?.trim() || `Student ${idx}`,
        roll_no: p.detected_roll_no?.trim() || `AUTO-${String(idx).padStart(2, "0")}`,
        page_nos: [p.page_no],
        confidence: p.confidence,
      });
    } else {
      const current = groups[groups.length - 1]!;
      current.page_nos.push(p.page_no);
      current.confidence = Math.min(current.confidence, p.confidence);
    }
  }

  return groups;
}

/**
 * Computes the Dual Metric Honesty Card (AI vs Teacher MAE & Flag Recall).
 * Works on both:
 *  - Teacher-approved answers stored in the exam (live baseline)
 *  - External blind `teacher_marks.csv` comparisons
 */
export function computeDualEvalMetrics(
  pairs: Array<{
    marks_ai: number | null;
    marks_teacher: number;
    flagged: boolean;
    edited?: boolean;
  }>,
  source: EvalMetrics["source"] = "teacher_approved",
): EvalMetrics {
  const valid = pairs.filter((p) => p.marks_ai !== null);
  if (valid.length === 0) {
    return {
      compared_count: 0,
      mae: 0,
      within_half_pct: 100,
      big_disagreements: 0,
      big_disagreements_flagged: 0,
      flag_recall_pct: 100,
      teacher_edit_rate_pct: 0,
      source,
    };
  }

  let absErrSum = 0;
  let withinHalf = 0;
  let bigDisagreements = 0;
  let bigFlagged = 0;
  let edited = 0;

  for (const p of valid) {
    const ai = p.marks_ai as number;
    const diff = Math.abs(ai - p.marks_teacher);
    absErrSum += diff;
    if (diff <= 0.5) withinHalf += 1;
    if (diff >= 1.0) {
      bigDisagreements += 1;
      if (p.flagged) bigFlagged += 1;
    }
    if (p.edited ?? diff > 0) edited += 1;
  }

  return {
    compared_count: valid.length,
    mae: round2(absErrSum / valid.length),
    within_half_pct: round1((withinHalf / valid.length) * 100),
    big_disagreements: bigDisagreements,
    big_disagreements_flagged: bigFlagged,
    flag_recall_pct:
      bigDisagreements > 0 ? round1((bigFlagged / bigDisagreements) * 100) : 100,
    teacher_edit_rate_pct: round1((edited / valid.length) * 100),
    source,
  };
}

export function computeEvalFromApprovedAnswers(answers: Answer[]): EvalMetrics {
  const approved = answers.filter(
    (a) => a.review_status === "approved" && a.marks_ai !== null,
  );
  return computeDualEvalMetrics(
    approved.map((a) => ({
      marks_ai: a.marks_ai,
      marks_teacher: a.marks_final ?? a.marks_ai ?? 0,
      flagged: a.flags.length > 0,
      edited: a.marks_final !== null && a.marks_final !== a.marks_ai,
    })),
    "teacher_approved",
  );
}
