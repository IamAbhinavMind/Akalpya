import { NextResponse } from "next/server";
import { analyzeInstantAnswerSheet } from "@/lib/ai/instant-eval";
import { InstantAnalyzeRequestSchema } from "@/lib/contracts";
import { apiError, checkRateLimit, parseBody } from "@/lib/server/http";

export const maxDuration = 300;

export async function POST(request: Request) {
  const limited = checkRateLimit(request, "demo-analyze", 12);
  if (limited) return limited;

  const { data, error } = await parseBody(request, InstantAnalyzeRequestSchema);
  if (error) return error;

  try {
    const result = await analyzeInstantAnswerSheet({
      images: data.images.map((img) => ({
        mimeType: img.mimeType,
        dataBase64: img.dataBase64,
      })),
      subject: data.subject,
      questionHint: data.question_hint,
      maxMarksPerQuestion: data.max_marks_per_question,
      preprocessingApplied: data.preprocessing_applied,
    });

    return NextResponse.json(result);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Could not analyze answer sheet.";
    return apiError(
      502,
      "instant_analyze_failed",
      msg,
      "Check image clarity and try again, or try fewer pages at once.",
    );
  }
}
