import { NextResponse } from "next/server";
import { StudentInputSchema } from "@/lib/contracts";
import { getRepo } from "@/lib/repo";
import { apiError, parseBody } from "@/lib/server/http";

export async function POST(request: Request) {
  const { data, error } = await parseBody(request, StudentInputSchema);
  if (error) return error;

  try {
    const repo = getRepo();
    const exam = await repo.getExam(data.exam_id);
    if (!exam) {
      return apiError(404, "exam_not_found", "Exam not found.", "Select a valid exam before adding students.");
    }
    const student = await repo.createStudent(data);
    return NextResponse.json(student, { status: 201 });
  } catch (err) {
    return apiError(
      500,
      "create_student_failed",
      err instanceof Error ? err.message : "Could not add student.",
      "Check the student name and roll number and try again.",
    );
  }
}
