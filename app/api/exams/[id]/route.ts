import { NextResponse } from "next/server";
import { getRepo } from "@/lib/repo";
import { apiError } from "@/lib/server/http";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const exam = await getRepo().getExam(id);
    if (!exam) {
      return apiError(404, "exam_not_found", "Exam not found.", "Return to the exams list and select an existing exam.");
    }
    return NextResponse.json(exam);
  } catch (err) {
    return apiError(
      500,
      "get_exam_failed",
      err instanceof Error ? err.message : "Could not load exam.",
      "Refresh the page and try again.",
    );
  }
}
