import type {
  Answer,
  AnswerCluster,
  CalibrationCandidate,
  Grade,
  Question,
  Student,
} from "@/lib/contracts";
import { clamp, computeMarksFromGrade, effectiveMarks } from "./marks";
import { buildLocalEmbedding, cosineSimilarity } from "./similarity";

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

function getRubricAwarded(grade: Grade | null, rubricId: string, maxMarks: number): number {
  if (!grade) return 0;
  const entry = grade.rubric_scores.find((s) => s.rubric_id === rubricId);
  if (!entry) return 0;
  return clamp(entry.awarded, 0, maxMarks);
}

/**
 * Returns a new Grade with one rubric point updated to `newAwarded`.
 * Marks remain computed strictly by `computeMarksFromGrade` in code.
 */
export function applyRubricAwardToGrade(
  grade: Grade | null,
  rubricId: string,
  newAwarded: number,
  maxMarks: number,
  note?: string,
): Grade {
  const clamped = clamp(newAwarded, 0, maxMarks);
  const existingScores = grade?.rubric_scores ?? [];
  const found = existingScores.some((s) => s.rubric_id === rubricId);

  const nextScores = found
    ? existingScores.map((s) =>
        s.rubric_id === rubricId ? { ...s, awarded: clamped } : s,
      )
    : [
        ...existingScores,
        { rubric_id: rubricId, awarded: clamped, evidence: note?.trim() || "Calibrated by faculty" },
      ];

  const reasoning = grade?.reasoning
    ? note?.trim()
      ? `${grade.reasoning} [Calibrated: ${note.trim()}]`.slice(0, 580)
      : grade.reasoning
    : note?.trim() || "Updated through Rubric Ripple calibration.";

  return {
    rubric_scores: nextScores,
    reasoning,
    confidence: Math.max(grade?.confidence ?? 0.9, 0.88),
  };
}

/**
 * Finds all peer answers on the same question where updating `rubricId`
 * to `newAwarded` changes their awarded score.
 * Ranks highest similarity to the source answer first so the professor can
 * ripple a partial-credit decision consistently across the class.
 */
export function findCalibrationCandidates(params: {
  sourceAnswer: Answer;
  allAnswers: Answer[];
  students: Student[];
  question: Question;
  rubricId: string;
  newAwarded: number;
}): CalibrationCandidate[] {
  const { sourceAnswer, allAnswers, students, question, rubricId, newAwarded } = params;
  const rubricPoint = question.rubric.find((r) => r.id === rubricId);
  if (!rubricPoint) return [];

  const targetAwarded = clamp(newAwarded, 0, rubricPoint.marks);
  const studentMap = new Map(students.map((s) => [s.id, s]));
  const sourceVec =
    sourceAnswer.embedding && sourceAnswer.embedding.length > 0
      ? sourceAnswer.embedding
      : buildLocalEmbedding(sourceAnswer.transcript);

  const candidates: CalibrationCandidate[] = [];

  for (const ans of allAnswers) {
    if (ans.question_id !== question.id) continue;
    if (ans.id === sourceAnswer.id) continue;
    if (!ans.attempted) continue;

    const currentAwarded = getRubricAwarded(ans.grade, rubricId, rubricPoint.marks);
    if (round2(currentAwarded) === round2(targetAwarded)) continue;

    const student = studentMap.get(ans.student_id);
    if (!student) continue;

    const peerVec =
      ans.embedding && ans.embedding.length > 0
        ? ans.embedding
        : buildLocalEmbedding(ans.transcript);

    const sim =
      sourceVec.length === peerVec.length && sourceVec.length > 0
        ? cosineSimilarity(sourceVec, peerVec)
        : 0;

    const updatedGrade = applyRubricAwardToGrade(
      ans.grade,
      rubricId,
      targetAwarded,
      rubricPoint.marks,
    );
    const currentTotal = effectiveMarks(ans);
    const proposedTotal = computeMarksFromGrade(
      updatedGrade,
      question.rubric,
      question.max_marks,
    );
    const delta = round2(proposedTotal - currentTotal);
    const excerpt = ans.transcript.trim().slice(0, 140);

    candidates.push({
      answer_id: ans.id,
      student_id: student.id,
      student_name: student.name,
      roll_no: student.roll_no,
      review_status: ans.review_status,
      similarity: Math.round(sim * 1000) / 1000,
      transcript_excerpt: excerpt + (ans.transcript.trim().length > 140 ? "…" : ""),
      current_rubric_awarded: round2(currentAwarded),
      proposed_rubric_awarded: round2(targetAwarded),
      current_total: round2(currentTotal),
      proposed_total: round2(proposedTotal),
      delta,
      // Auto-select similar unapproved peers by default; keep approved peers explicit opt-in
      recommended: ans.review_status !== "approved" && sim >= 0.45,
    });
  }

  return candidates.sort((a, b) => b.similarity - a.similarity || Math.abs(b.delta) - Math.abs(a.delta));
}

/**
 * Groups answers for a question by rubric-point outcome pattern (Gradescope-inspired
 * answer grouping tailored to descriptive rubric criteria).
 */
export function clusterAnswersForQuestion(
  answers: Answer[],
  students: Student[],
  question: Question,
): AnswerCluster[] {
  const studentMap = new Map(students.map((s) => [s.id, s]));
  const buckets = new Map<
    string,
    { label: string; missedIds: string[]; entries: Array<{ student: Student; marks: number }> }
  >();

  for (const ans of answers) {
    if (ans.question_id !== question.id) continue;
    const student = studentMap.get(ans.student_id);
    if (!student) continue;

    if (!ans.attempted) {
      const key = "unattempted";
      const existing = buckets.get(key) ?? {
        label: "Blank / not found",
        missedIds: question.rubric.map((r) => r.id),
        entries: [],
      };
      existing.entries.push({ student, marks: effectiveMarks(ans) });
      buckets.set(key, existing);
      continue;
    }

    const missed = question.rubric.filter(
      (r) => getRubricAwarded(ans.grade, r.id, r.marks) < r.marks,
    );

    const key =
      missed.length === 0
        ? "complete"
        : missed
            .map((m) => m.id)
            .sort()
            .join("+");

    const label =
      missed.length === 0
        ? "Covered all rubric points"
        : missed.length === 1
          ? `Missed: ${missed[0]?.text.slice(0, 56)}${(missed[0]?.text.length ?? 0) > 56 ? "…" : ""}`
          : `Missed ${missed.length} rubric points`;

    const existing = buckets.get(key) ?? {
      label,
      missedIds: missed.map((m) => m.id),
      entries: [],
    };
    existing.entries.push({ student, marks: effectiveMarks(ans) });
    buckets.set(key, existing);
  }

  return Array.from(buckets.entries())
    .map(([cluster_key, bucket]) => {
      const avg =
        bucket.entries.length > 0
          ? round2(
              bucket.entries.reduce((sum, e) => sum + e.marks, 0) / bucket.entries.length,
            )
          : 0;
      return {
        cluster_key,
        label: bucket.label,
        student_count: bucket.entries.length,
        avg_marks: avg,
        missed_rubric_ids: bucket.missedIds,
        sample_students: bucket.entries.map((e) => ({
          student_id: e.student.id,
          name: e.student.name,
          roll_no: e.student.roll_no,
          marks: e.marks,
        })),
      };
    })
    .sort((a, b) => b.student_count - a.student_count);
}

/**
 * Computes a live 0–100 class-wide Consistency Score based on:
 * - how rarely teacher overrides diverge from rubric sums (drift penalty)
 * - reward for completed Rubric Ripple calibrations
 */
export function computeConsistencyScore(
  answers: Answer[],
  calibrationEventCount: number,
): number {
  const graded = answers.filter((a) => a.attempted && a.grade !== null);
  if (graded.length === 0) return 100;

  const overrides = graded.filter((a) => a.overridden).length;
  const ungradedFailed = answers.filter((a) => a.flags.includes("grading_failed")).length;
  const lowConf = answers.filter(
    (a) => a.flags.includes("low_confidence") && a.review_status !== "approved",
  ).length;

  const penalty =
    (overrides / graded.length) * 35 +
    (ungradedFailed / Math.max(1, answers.length)) * 30 +
    (lowConf / Math.max(1, answers.length)) * 15;
  const calibrationBonus = Math.min(8, calibrationEventCount * 2);

  return Math.round(clamp(100 - penalty + calibrationBonus, 0, 100));
}
