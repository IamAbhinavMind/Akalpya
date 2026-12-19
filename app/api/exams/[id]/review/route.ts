import { NextResponse } from "next/server";
import type { Flag, ReviewAnswerItem, SimilarPeer, StudentWithPages } from "@/lib/contracts";
import { sortReviewQueue } from "@/lib/logic/flags";
import { effectiveMarks } from "@/lib/logic/marks";
import { getRepo } from "@/lib/repo";
import { apiError } from "@/lib/server/http";
import { computeExamSimilarity } from "@/lib/server/similarity";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const repo = getRepo();
    const exam = await repo.getExam(id);
    if (!exam) {
      return apiError(404, "exam_not_found", "Exam not found.", "Return to the exams list and select an exam.");
    }

    const [students, answers] = await Promise.all([
      repo.listStudents(id),
      repo.listAnswersByExam(id),
    ]);

    const pairs = await computeExamSimilarity(exam, students, answers);

    // Build lookup of similar peers per answer id
    const peersByAnswer = new Map<string, SimilarPeer[]>();
    for (const pair of pairs) {
      const listA = peersByAnswer.get(pair.student_a.answer_id) ?? [];
      listA.push({
        student_id: pair.student_b.id,
        student_name: pair.student_b.name,
        roll_no: pair.student_b.roll_no,
        answer_id: pair.student_b.answer_id,
        transcript: pair.student_b.transcript,
        similarity: pair.similarity,
        peer_model_similarity: pair.student_b.model_similarity,
        self_model_similarity: pair.student_a.model_similarity,
      });
      peersByAnswer.set(pair.student_a.answer_id, listA);

      const listB = peersByAnswer.get(pair.student_b.answer_id) ?? [];
      listB.push({
        student_id: pair.student_a.id,
        student_name: pair.student_a.name,
        roll_no: pair.student_a.roll_no,
        answer_id: pair.student_a.answer_id,
        transcript: pair.student_a.transcript,
        similarity: pair.similarity,
        peer_model_similarity: pair.student_a.model_similarity,
        self_model_similarity: pair.student_b.model_similarity,
      });
      peersByAnswer.set(pair.student_b.answer_id, listB);
    }

    const questionById = new Map(exam.questions.map((q) => [q.id, q]));
    const studentById = new Map(students.map((s) => [s.id, s]));
    const maxPossible = exam.questions.reduce((sum, q) => sum + q.max_marks, 0);

    const items: ReviewAnswerItem[] = answers.map((a) => {
      const q = questionById.get(a.question_id);
      const s = studentById.get(a.student_id);
      const peers = peersByAnswer.get(a.id) ?? [];
      const flags: Flag[] = [...a.flags];
      if (peers.length > 0) flags.push("similar");

      const { embedding: _drop, ...rest } = a;
      void _drop;
      return {
        ...rest,
        flags,
        question_number: q?.number ?? 1,
        student_name: s?.name ?? "Unknown",
        student_roll_no: s?.roll_no ?? "",
        similar_peers: peers,
      };
    });

    const sortedItems = sortReviewQueue(items);

    const studentsWithPages: StudentWithPages[] = await Promise.all(
      students.map(async (s) => {
        const [pages, sItems] = await Promise.all([
          repo.listSignedPages(s.id),
          Promise.resolve(sortedItems.filter((i) => i.student_id === s.id)),
        ]);
        const sAnswers = answers.filter((a) => a.student_id === s.id);
        return {
          ...s,
          pages,
          answer_count: sItems.length,
          reviewed_count: sItems.filter((i) => i.review_status === "approved").length,
          flagged_count: sItems.filter((i) => i.flags.length > 0).length,
          total_marks: Math.round(sAnswers.reduce((sum, a) => sum + effectiveMarks(a), 0) * 100) / 100,
          max_possible_marks: maxPossible,
        };
      }),
    );

    return NextResponse.json({
      exam,
      students: studentsWithPages,
      items: sortedItems,
      summary: {
        total_answers: sortedItems.length,
        reviewed_answers: sortedItems.filter((i) => i.review_status === "approved").length,
        flagged_answers: sortedItems.filter((i) => i.flags.length > 0).length,
      },
    });
  } catch (err) {
    return apiError(
      500,
      "review_failed",
      err instanceof Error ? err.message : "Could not load review queue.",
      "Refresh the page and try again.",
    );
  }
}
