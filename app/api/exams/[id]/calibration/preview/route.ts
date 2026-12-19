import { NextResponse } from "next/server";
import { CalibrationPreviewRequestSchema } from "@/lib/contracts";
import { findCalibrationCandidates } from "@/lib/logic/calibration";
import { clamp } from "@/lib/logic/marks";
import { getRepo } from "@/lib/repo";
import { apiError, parseBody } from "@/lib/server/http";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { data, error } = await parseBody(request, CalibrationPreviewRequestSchema);
  if (error) return error;

  try {
    const { id } = await context.params;
    const repo = getRepo();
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

    const [students, answers] = await Promise.all([
      repo.listStudents(id),
      repo.listAnswersByExam(id),
    ]);

    const sourceAnswer = answers.find((a) => a.id === data.source_answer_id);
    if (!sourceAnswer) {
      return apiError(404, "answer_not_found", "Source answer not found.", "Reload the review screen.");
    }

    const sourceStudent = students.find((s) => s.id === sourceAnswer.student_id);
    const clampedAward = clamp(data.new_awarded, 0, rubricPoint.marks);
    const prevScore =
      sourceAnswer.grade?.rubric_scores.find((s) => s.rubric_id === data.rubric_id)?.awarded ?? 0;

    const candidates = findCalibrationCandidates({
      sourceAnswer,
      allAnswers: answers,
      students,
      question,
      rubricId: data.rubric_id,
      newAwarded: clampedAward,
    });

    return NextResponse.json({
      question_id: question.id,
      question_number: question.number,
      rubric_id: rubricPoint.id,
      rubric_text: rubricPoint.text,
      rubric_max_marks: rubricPoint.marks,
      source_answer_id: sourceAnswer.id,
      source_student_name: sourceStudent?.name ?? "Student",
      previous_awarded: prevScore,
      new_awarded: clampedAward,
      candidates,
    });
  } catch (err) {
    return apiError(
      500,
      "calibration_preview_failed",
      err instanceof Error ? err.message : "Could not preview calibration ripple.",
      "Try again shortly.",
    );
  }
}
