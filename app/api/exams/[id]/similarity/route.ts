import { NextResponse } from "next/server";
import { getRepo } from "@/lib/repo";
import { apiError } from "@/lib/server/http";
import { computeExamSimilarity } from "@/lib/server/similarity";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const repo = getRepo();
    const exam = await repo.getExam(id);
    if (!exam) {
      return apiError(404, "exam_not_found", "Exam not found.", "Return to the exams list.");
    }

    const [students, answers] = await Promise.all([
      repo.listStudents(id),
      repo.listAnswersByExam(id),
    ]);

    const pairs = await computeExamSimilarity(exam, students, answers);
    return NextResponse.json({ pairs });
  } catch (err) {
    return apiError(
      500,
      "similarity_failed",
      err instanceof Error ? err.message : "Could not compute similarity pairs.",
      "Refresh the page and try again.",
    );
  }
}
