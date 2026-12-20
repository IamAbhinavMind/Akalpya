import { NextResponse } from "next/server";
import { formatGeminiError } from "@/lib/ai/gemini";
import {
  analyzeInstantAnswerSheet,
  MissingGeminiKeyError,
} from "@/lib/ai/instant-eval";
import { InstantAnalyzeRequestSchema } from "@/lib/contracts";
import { apiError, checkRateLimit, parseBody } from "@/lib/server/http";

export const maxDuration = 300;

export async function POST(request: Request) {
  const limited = checkRateLimit(request, "demo-analyze", 15);
  if (limited) return limited;

  const { data, error } = await parseBody(request, InstantAnalyzeRequestSchema);
  if (error) return error;

  const apiKeyOverride = request.headers.get("x-gemini-api-key") ?? undefined;

  const hasQuestionContext =
    Boolean(data.question_images && data.question_images.length > 0) ||
    Boolean(data.question_paper_text && data.question_paper_text.trim().length > 0);

  if (!hasQuestionContext && !data.is_sample_fixture) {
    return apiError(
      400,
      "missing_question_paper",
      "Both the Question Paper and Student Answer Sheet are required to evaluate.",
      "Upload the Question Paper PDF/image (or paste its text) alongside the Student Answer Sheet.",
    );
  }

  try {
    const result = await analyzeInstantAnswerSheet({
      studentImages: data.images.map((img) => ({
        pageNo: img.pageNo,
        mimeType: img.mimeType,
        dataBase64: img.dataBase64,
      })),
      questionImages: data.question_images?.map((img) => ({
        pageNo: img.pageNo,
        mimeType: img.mimeType,
        dataBase64: img.dataBase64,
      })),
      questionPaperText: data.question_paper_text,
      answerKeyText: data.answer_key_text,
      subject: data.subject,
      questionHint: data.question_hint,
      maxMarksPerQuestion: data.max_marks_per_question,
      preprocessingApplied: data.preprocessing_applied,
      isSampleFixture: data.is_sample_fixture,
      apiKeyOverride,
    });

    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof MissingGeminiKeyError) {
      return apiError(
        503,
        err.code,
        err.message,
        "Add GEMINI_API_KEY in Vercel Environment Variables, or paste your Gemini API key in the session key field on /demo.",
      );
    }
    const msg = formatGeminiError(err);
    return apiError(
      502,
      "instant_analyze_failed",
      msg || "Could not analyze answer sheet.",
      "Please wait a moment and tap Retry, or try uploading fewer pages per batch.",
    );
  }
}
