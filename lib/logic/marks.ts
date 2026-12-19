import type { Answer, Grade, RubricPoint } from "@/lib/contracts";

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Computes marks deterministically in code from rubric_scores (PRD §6.4, D3).
 * - Unknown rubric IDs are ignored.
 * - Each point score is clamped to [0, point.marks].
 * - Duplicate entries for the same rubric_id use the latest entry only.
 * - Final sum is clamped to [0, maxMarks].
 */
export function computeMarksFromGrade(
  grade: Pick<Grade, "rubric_scores">,
  rubric: RubricPoint[],
  maxMarks: number,
): number {
  const rubricMap = new Map<string, RubricPoint>();
  for (const point of rubric) {
    rubricMap.set(point.id, point);
  }

  const awardedById = new Map<string, number>();
  for (const score of grade.rubric_scores) {
    const point = rubricMap.get(score.rubric_id);
    if (!point) continue;
    const clampedAwarded = clamp(score.awarded, 0, point.marks);
    awardedById.set(score.rubric_id, clampedAwarded);
  }

  let total = 0;
  for (const value of awardedById.values()) {
    total += value;
  }

  return round2(clamp(total, 0, maxMarks));
}

export function computeMissingPoints(
  grade: Grade | null,
  rubric: RubricPoint[],
): RubricPoint[] {
  if (!grade) return [...rubric];

  const awardedById = new Map<string, number>();
  for (const score of grade.rubric_scores) {
    awardedById.set(score.rubric_id, score.awarded);
  }

  return rubric.filter((point) => {
    const awarded = clamp(awardedById.get(point.id) ?? 0, 0, point.marks);
    return awarded < point.marks;
  });
}

export function effectiveMarks(
  answer: Pick<Answer, "marks_ai" | "marks_final">,
): number {
  return answer.marks_final ?? answer.marks_ai ?? 0;
}

export function isOverridden(
  marksFinal: number | null,
  grade: Grade | null,
  rubric: RubricPoint[],
  maxMarks: number,
  marksAi: number | null,
): boolean {
  if (marksFinal === null) return false;
  const baseline = grade
    ? computeMarksFromGrade(grade, rubric, maxMarks)
    : (marksAi ?? 0);
  return round2(marksFinal) !== round2(baseline);
}

/**
 * Deterministic string hash (FNV-1a 32-bit hex) suitable for caching reports
 * in both Node and browser environments without native crypto imports.
 */
export function computeMarksHash(
  answers: Array<Pick<Answer, "question_id" | "marks_ai" | "marks_final" | "review_status">>,
): string {
  const canonical = [...answers]
    .sort((a, b) => a.question_id.localeCompare(b.question_id))
    .map((a) => `${a.question_id}:${effectiveMarks(a)}:${a.review_status}`)
    .join("|");

  let hash = 0x811c9dc5;
  for (let i = 0; i < canonical.length; i++) {
    hash ^= canonical.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}
