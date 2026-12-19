import { NextResponse } from "next/server";
import { draftRubricFromModelAnswer } from "@/lib/ai/rubric";
import { RubricDraftRequestSchema } from "@/lib/contracts";
import { apiError, parseBody } from "@/lib/server/http";

export const maxDuration = 300;

export async function POST(request: Request) {
  const { data, error } = await parseBody(request, RubricDraftRequestSchema);
  if (error) return error;

  try {
    const draft = await draftRubricFromModelAnswer({
      prompt: data.prompt,
      modelAnswer: data.model_answer,
      maxMarks: data.max_marks,
    });
    return NextResponse.json(draft);
  } catch (err) {
    return apiError(
      502,
      "rubric_draft_failed",
      err instanceof Error ? err.message : "Could not draft rubric points.",
      "Add rubric points manually or try again shortly.",
    );
  }
}
