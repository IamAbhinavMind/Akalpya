import { NextResponse } from "next/server";
import { config } from "@/lib/config";
import { AnswerPatchSchema } from "@/lib/contracts";
import { computeFlags } from "@/lib/logic/flags";
import { clamp, isOverridden } from "@/lib/logic/marks";
import { getRepo } from "@/lib/repo";
import { apiError, parseBody } from "@/lib/server/http";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { data, error } = await parseBody(request, AnswerPatchSchema);
  if (error) return error;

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

    const patch: Parameters<typeof repo.updateAnswer>[1] = {};

    if (data.transcript !== undefined && data.transcript !== existing.transcript) {
      patch.transcript = data.transcript;
      patch.transcript_edited = true;
      patch.embedding = null; // Recomputed lazily by similarity route (PRD §6.6)
      patch.flags = computeFlags(
        {
          attempted: data.transcript.trim().length > 0,
          transcript: data.transcript,
          legibility: existing.legibility,
          confidence: existing.confidence,
          gradingFailed: existing.flags.includes("grading_failed"),
          maxMarks: question.max_marks,
        },
        config.thresholds,
      );
      patch.attempted = data.transcript.trim().length > 0;
    }

    if (data.marks_final !== undefined) {
      const clamped =
        data.marks_final === null ? null : clamp(data.marks_final, 0, question.max_marks);
      patch.marks_final = clamped;
      patch.overridden = isOverridden(
        clamped,
        existing.grade,
        question.rubric,
        question.max_marks,
        existing.marks_ai,
      );
    }

    if (data.review_status !== undefined) {
      patch.review_status = data.review_status;
    }

    const updated = await repo.updateAnswer(id, patch);
    const { embedding: _drop, ...safe } = updated;
    void _drop;
    return NextResponse.json(safe);
  } catch (err) {
    return apiError(
      500,
      "update_answer_failed",
      err instanceof Error ? err.message : "Could not save answer changes.",
      "Try saving again.",
    );
  }
}
