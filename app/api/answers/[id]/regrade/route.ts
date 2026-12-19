import { NextResponse } from "next/server";
import { gradeAnswerText } from "@/lib/ai/grade";
import { config } from "@/lib/config";
import { computeFlags } from "@/lib/logic/flags";
import { computeMarksFromGrade } from "@/lib/logic/marks";
import { buildLocalEmbedding } from "@/lib/logic/similarity";
import { getRepo } from "@/lib/repo";
import { apiError, checkRateLimit } from "@/lib/server/http";

export const maxDuration = 300;

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const limited = checkRateLimit(request, "regrade");
  if (limited) return limited;

  try {
    const { id } = await context.params;
    const repo = getRepo();
    const existing = await repo.getAnswer(id);
    if (!existing) {
      return apiError(404, "answer_not_found", "Answer not found.", "Reload the review screen.");
    }

    const question = await repo.getQuestion(existing.question_id);
    if (!question) {
      return apiError(404, "question_not_found", "Question not found.", "Reload the review screen.");
    }

    if (!existing.transcript.trim()) {
      const updated = await repo.updateAnswer(id, {
        attempted: false,
        grade: null,
        confidence: 1,
        marks_ai: 0,
        marks_final: null,
        overridden: false,
        flags: computeFlags(
          {
            attempted: false,
            transcript: "",
            legibility: existing.legibility,
            confidence: 1,
            gradingFailed: false,
            maxMarks: question.max_marks,
          },
          config.thresholds,
        ),
        embedding: null,
      });
      const { embedding: _drop, ...safe } = updated;
      void _drop;
      return NextResponse.json(safe);
    }

    // Offline DEMO_MODE fallback when Gemini API key is not configured
    if (!config.gemini.apiKey) {
      const existingGrade = existing.grade;
      const flags = computeFlags(
        {
          attempted: true,
          transcript: existing.transcript,
          legibility: existing.legibility,
          confidence: existingGrade ? Math.max(0.75, existingGrade.confidence) : 0.78,
          gradingFailed: false,
          maxMarks: question.max_marks,
        },
        config.thresholds,
      );
      const updated = await repo.updateAnswer(id, {
        flags,
        confidence: existingGrade ? Math.max(0.75, existingGrade.confidence) : 0.78,
        embedding: buildLocalEmbedding(existing.transcript),
      });
      const { embedding: _drop, ...safe } = updated;
      void _drop;
      return NextResponse.json({ ...safe, demo_mode: true });
    }

    const grade = await gradeAnswerText({
      studentId: existing.student_id,
      answerId: existing.id,
      question,
      transcript: existing.transcript,
    });
    const marksAi = computeMarksFromGrade(grade, question.rubric, question.max_marks);
    const flags = computeFlags(
      {
        attempted: true,
        transcript: existing.transcript,
        legibility: existing.legibility,
        confidence: grade.confidence,
        gradingFailed: false,
        maxMarks: question.max_marks,
      },
      config.thresholds,
    );

    const updated = await repo.updateAnswer(id, {
      grade,
      confidence: grade.confidence,
      marks_ai: marksAi,
      marks_final: null,
      overridden: false,
      flags,
      review_status: "pending",
      embedding: null,
    });

    const { embedding: _drop, ...safe } = updated;
    void _drop;
    return NextResponse.json(safe);
  } catch (err) {
    return apiError(
      502,
      "regrade_failed",
      err instanceof Error ? err.message : "Could not re-grade this answer.",
      "You can mark this answer manually and approve it.",
    );
  }
}
