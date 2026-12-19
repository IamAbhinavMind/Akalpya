import { NextResponse } from "next/server";
import {
  clusterAnswersForQuestion,
  computeConsistencyScore,
} from "@/lib/logic/calibration";
import { getRepo } from "@/lib/repo";
import { apiError } from "@/lib/server/http";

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

    const [students, answers, events] = await Promise.all([
      repo.listStudents(id),
      repo.listAnswersByExam(id),
      repo.listCalibrationEvents(id),
    ]);

    const sortedQuestions = [...exam.questions].sort((a, b) => a.number - b.number);
    const clustersByQuestion = sortedQuestions.map((q) => ({
      question_id: q.id,
      question_number: q.number,
      topic: q.topic,
      clusters: clusterAnswersForQuestion(answers, students, q),
    }));

    const consistencyScore = computeConsistencyScore(answers, events.length);
    const calibratedAnswers = events.reduce((s, e) => s + e.affected_count, 0);

    return NextResponse.json({
      consistency_score: consistencyScore,
      calibrated_answers: calibratedAnswers,
      total_events: events.length,
      clusters_by_question: clustersByQuestion,
      events,
    });
  } catch (err) {
    return apiError(
      500,
      "calibration_summary_failed",
      err instanceof Error ? err.message : "Could not load calibration summary.",
      "Refresh the page and try again.",
    );
  }
}
