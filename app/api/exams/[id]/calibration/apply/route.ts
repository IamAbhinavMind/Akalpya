import { NextResponse } from "next/server";
import { getCurrentFaculty } from "@/lib/auth/session";
import { CalibrationApplyRequestSchema } from "@/lib/contracts";
import { applyRubricAwardToGrade } from "@/lib/logic/calibration";
import { clamp, computeMarksFromGrade } from "@/lib/logic/marks";
import { getRepo } from "@/lib/repo";
import { apiError, parseBody } from "@/lib/server/http";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { data, error } = await parseBody(request, CalibrationApplyRequestSchema);
  if (error) return error;

  try {
    const { id } = await context.params;
    const repo = getRepo();
    const faculty = await getCurrentFaculty();
    const exam = await repo.getExam(id);
    if (!exam) {
      return apiError(404, "exam_not_found", "Exam not found.", "Return to the exams list.");
    }

    const question = exam.questions.find((q) => q.id === data.question_id);
    if (!question) {
      return apiError(404, "question_not_found", "Question not found.", "Reload the review screen.");
    }

    const rubricPoint = question.rubric.find((r) => r.id === data.rubric_id);
    if (!rubricPoint) {
      return apiError(404, "rubric_not_found", "Rubric point not found.", "Reload the review screen.");
    }

    const targetAward = clamp(data.new_awarded, 0, rubricPoint.marks);
    const sourceAnswer = await repo.getAnswer(data.source_answer_id);
    const previousAwarded =
      sourceAnswer?.grade?.rubric_scores.find((s) => s.rubric_id === data.rubric_id)?.awarded ?? null;

    // Always apply to source answer + checked peer answers uniquely
    const idsToUpdate = Array.from(
      new Set([data.source_answer_id, ...data.target_answer_ids]),
    );

    const updatedIds: string[] = [];
    for (const answerId of idsToUpdate) {
      const existing = await repo.getAnswer(answerId);
      if (!existing || existing.question_id !== question.id) continue;

      const updatedGrade = applyRubricAwardToGrade(
        existing.grade,
        rubricPoint.id,
        targetAward,
        rubricPoint.marks,
        data.note,
      );
      const recalculatedMarks = computeMarksFromGrade(
        updatedGrade,
        question.rubric,
        question.max_marks,
      );

      await repo.updateAnswer(answerId, {
        grade: updatedGrade,
        confidence: updatedGrade.confidence,
        marks_final: recalculatedMarks,
        overridden: false,
        flags: existing.flags.filter((f) => f !== "low_confidence" && f !== "grading_failed"),
      });
      updatedIds.push(answerId);
    }

    const event = await repo.recordCalibrationEvent({
      exam_id: exam.id,
      question_id: question.id,
      question_number: question.number,
      rubric_id: rubricPoint.id,
      rubric_text: rubricPoint.text,
      source_answer_id: data.source_answer_id,
      note:
        data.note.trim() ||
        `Set "${rubricPoint.text}" to ${targetAward}/${rubricPoint.marks} across ${updatedIds.length} scripts.`,
      previous_awarded: previousAwarded,
      new_awarded: targetAward,
      affected_answer_ids: updatedIds,
      created_by: faculty?.auth_provider === "supabase" ? faculty.id : null,
      created_by_name: faculty?.full_name ?? "University Faculty",
    });

    return NextResponse.json({
      event,
      updated_count: updatedIds.length,
      updated_answer_ids: updatedIds,
    });
  } catch (err) {
    return apiError(
      500,
      "calibration_apply_failed",
      err instanceof Error ? err.message : "Could not apply calibration ripple.",
      "Refresh the review screen and try again.",
    );
  }
}
