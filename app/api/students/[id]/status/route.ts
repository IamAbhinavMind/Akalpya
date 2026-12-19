import { NextResponse } from "next/server";
import { getRepo } from "@/lib/repo";
import { apiError } from "@/lib/server/http";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const repo = getRepo();
    const student = await repo.getStudent(id);
    if (!student) {
      return apiError(404, "student_not_found", "Student not found.", "Reload the sheets page.");
    }

    const [exam, pages, answers] = await Promise.all([
      repo.getExam(student.exam_id),
      repo.listPages(id),
      repo.listAnswersByStudent(id),
    ]);

    return NextResponse.json({
      id: student.id,
      status: student.status,
      error: student.error,
      processed_at: student.processed_at,
      progress: {
        pages_uploaded: pages.length,
        answers_transcribed: answers.length,
        answers_graded: answers.filter((a) => a.grade !== null || !a.attempted).length,
        total_questions: exam?.questions.length ?? 0,
        flagged_count: answers.filter((a) => a.flags.length > 0).length,
      },
    });
  } catch (err) {
    return apiError(
      500,
      "status_failed",
      err instanceof Error ? err.message : "Could not load student status.",
      "Refresh the page to check status again.",
    );
  }
}
