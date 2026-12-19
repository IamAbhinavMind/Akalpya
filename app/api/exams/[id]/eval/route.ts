import { NextResponse } from "next/server";
import { z } from "zod";
import {
  computeDualEvalMetrics,
  computeEvalFromApprovedAnswers,
} from "@/lib/logic/eval";
import { getRepo } from "@/lib/repo";
import { apiError, parseBody } from "@/lib/server/http";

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
    const answers = await repo.listAnswersByExam(id);
    const metrics = computeEvalFromApprovedAnswers(answers);
    return NextResponse.json(metrics);
  } catch (err) {
    return apiError(
      500,
      "eval_failed",
      err instanceof Error ? err.message : "Could not compute evaluation metrics.",
      "Refresh the page and try again.",
    );
  }
}

const CsvEvalRequestSchema = z.object({
  rows: z
    .array(
      z.object({
        student: z.string().min(1),
        question: z.number().int().positive(),
        marks: z.number().finite().min(0),
      }),
    )
    .min(1),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { data, error } = await parseBody(request, CsvEvalRequestSchema);
  if (error) return error;

  try {
    const { id } = await context.params;
    const repo = getRepo();
    const exam = await repo.getExam(id);
    if (!exam) {
      return apiError(404, "exam_not_found", "Exam not found.", "Return to the exams list.");
    }
    const [students, answers] = await Promise.all([
      repo.listStudents(id),
      repo.listAnswersByExam(id),
    ]);

    const qByNum = new Map(exam.questions.map((q) => [q.number, q]));
    const sByKey = new Map<string, string>();
    for (const s of students) {
      sByKey.set(s.roll_no.toLowerCase(), s.id);
      sByKey.set(s.name.toLowerCase(), s.id);
    }

    const pairs: Array<{
      marks_ai: number | null;
      marks_teacher: number;
      flagged: boolean;
      edited: boolean;
    }> = [];

    for (const row of data.rows) {
      const studentId = sByKey.get(row.student.trim().toLowerCase());
      const q = qByNum.get(row.question);
      if (!studentId || !q) continue;
      const ans = answers.find(
        (a) => a.student_id === studentId && a.question_id === q.id,
      );
      if (!ans) continue;
      pairs.push({
        marks_ai: ans.marks_ai,
        marks_teacher: row.marks,
        flagged: ans.flags.length > 0,
        edited: ans.marks_final !== null && ans.marks_final !== ans.marks_ai,
      });
    }

    if (pairs.length === 0) {
      return apiError(
        400,
        "no_csv_matches",
        "No CSV rows matched students and question numbers in this exam.",
        "Use format: student,question,marks (e.g. 24CS01,1,4.5).",
      );
    }

    return NextResponse.json(computeDualEvalMetrics(pairs, "csv_upload"));
  } catch (err) {
    return apiError(
      500,
      "csv_eval_failed",
      err instanceof Error ? err.message : "Could not evaluate uploaded CSV.",
      "Check the CSV formatting and try again.",
    );
  }
}
