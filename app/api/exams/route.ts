import { NextResponse } from "next/server";
import { getCurrentFaculty } from "@/lib/auth/session";
import { ExamInputSchema } from "@/lib/contracts";
import { getRepo } from "@/lib/repo";
import { apiError, parseBody } from "@/lib/server/http";

export async function GET() {
  try {
    const repo = getRepo();
    const faculty = await getCurrentFaculty();
    const exams = await repo.listExams(
      repo.mode === "supabase" ? faculty?.id ?? null : null,
    );
    return NextResponse.json({ exams, mode: repo.mode, faculty });
  } catch (err) {
    return apiError(
      500,
      "list_exams_failed",
      err instanceof Error ? err.message : "Could not load exams.",
      "Refresh the page or check the database connection.",
    );
  }
}

export async function POST(request: Request) {
  const { data, error } = await parseBody(request, ExamInputSchema);
  if (error) return error;

  try {
    const repo = getRepo();
    const faculty = await getCurrentFaculty();
    const exam = await repo.createExam(
      data,
      repo.mode === "supabase" ? faculty?.id ?? null : null,
    );
    return NextResponse.json(exam, { status: 201 });
  } catch (err) {
    return apiError(
      500,
      "create_exam_failed",
      err instanceof Error ? err.message : "Could not create exam.",
      "Verify all questions and rubric points, then try again.",
    );
  }
}
