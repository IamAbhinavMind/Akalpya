import { NextResponse } from "next/server";
import { computeInsights } from "@/lib/logic/analytics";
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

    const similarPairs = await computeExamSimilarity(exam, students, answers);
    const insights = computeInsights({
      questions: exam.questions,
      students,
      answers,
      similarPairs,
    });

    return NextResponse.json(insights);
  } catch (err) {
    return apiError(
      500,
      "insights_failed",
      err instanceof Error ? err.message : "Could not compute insights.",
      "Refresh the page and try again.",
    );
  }
}
