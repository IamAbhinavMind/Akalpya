import { NextResponse } from "next/server";
import { processStudentPipeline } from "@/lib/ai/pipeline";
import { getRepo } from "@/lib/repo";
import { apiError, checkRateLimit } from "@/lib/server/http";

export const maxDuration = 300;

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const limited = checkRateLimit(request, "process");
  if (limited) return limited;

  try {
    const { id } = await context.params;
    const url = new URL(request.url);
    const force = url.searchParams.get("force") === "1";

    const student = await getRepo().getStudent(id);
    if (!student) {
      return apiError(404, "student_not_found", "Student not found.", "Reload the sheets screen and try again.");
    }

    const result = await processStudentPipeline(id, { force });
    return NextResponse.json(result);
  } catch (err) {
    return apiError(
      500,
      "process_failed",
      err instanceof Error ? err.message : "Processing failed.",
      "Check that at least one scan is uploaded, then click Retry.",
    );
  }
}
