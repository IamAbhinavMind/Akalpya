import { NextResponse } from "next/server";
import { generateStudentReport } from "@/lib/ai/report";
import { computeMarksHash, effectiveMarks } from "@/lib/logic/marks";
import { getRepo } from "@/lib/repo";
import { apiError } from "@/lib/server/http";

export const maxDuration = 300;

async function buildPayload(studentId: string, generateIfMissing: boolean) {
  const repo = getRepo();
  const student = await repo.getStudent(studentId);
  if (!student) return { error: apiError(404, "student_not_found", "Student not found.", "Return to the reports list.") };

  const [exam, answers, existingReport] = await Promise.all([
    repo.getExam(student.exam_id),
    repo.listAnswersByStudent(studentId),
    repo.getReport(studentId),
  ]);

  if (!exam) return { error: apiError(404, "exam_not_found", "Exam not found.", "Return to the exams list.") };

  const hash = computeMarksHash(answers);
  let stored = existingReport;

  if (!stored || stored.marks_hash !== hash) {
    if (!generateIfMissing && !stored) {
      return {
        error: apiError(404, "report_not_generated", "Report has not been generated yet.", "Click Generate report to build feedback from the marks."),
      };
    }
    if (generateIfMissing) {
      const content = await generateStudentReport({
        examTitle: exam.title,
        studentId: student.id,
        studentName: student.name,
        questions: exam.questions,
        answers,
      });
      stored = await repo.saveReport(student.id, content, hash);
    }
  }

  if (!stored) {
    return { error: apiError(404, "report_not_found", "Report not available.", "Generate the report first.") };
  }

  const ansByQ = new Map(answers.map((a) => [a.question_id, a]));
  const feedbackByNum = new Map(stored.content.per_question.map((f) => [f.number, f.feedback]));

  const questions = [...exam.questions]
    .sort((a, b) => a.number - b.number)
    .map((q) => {
      const ans = ansByQ.get(q.id);
      return {
        number: q.number,
        topic: q.topic,
        prompt: q.prompt,
        max_marks: q.max_marks,
        effective_marks: ans ? effectiveMarks(ans) : 0,
        feedback: feedbackByNum.get(q.number) ?? "Reviewed by teacher.",
      };
    });

  const totalMarks = Math.round(questions.reduce((s, q) => s + q.effective_marks, 0) * 100) / 100;
  const maxPossible = Math.round(questions.reduce((s, q) => s + q.max_marks, 0) * 100) / 100;
  const percentage = maxPossible > 0 ? Math.round((totalMarks / maxPossible) * 1000) / 10 : 0;

  return {
    data: {
      exam: {
        id: exam.id,
        title: exam.title,
        subject: exam.subject,
        created_at: exam.created_at,
      },
      student,
      questions,
      total_marks: totalMarks,
      max_possible_marks: maxPossible,
      percentage,
      report: stored.content,
      generated_at: stored.generated_at,
      unapproved_count: answers.filter((a) => a.review_status !== "approved").length,
    },
  };
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const result = await buildPayload(id, true);
    if ("error" in result && result.error) return result.error;
    return NextResponse.json(result.data);
  } catch (err) {
    return apiError(
      500,
      "get_report_failed",
      err instanceof Error ? err.message : "Could not load student report.",
      "Refresh the page and try again.",
    );
  }
}

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const result = await buildPayload(id, true);
    if ("error" in result && result.error) return result.error;
    return NextResponse.json(result.data);
  } catch (err) {
    return apiError(
      502,
      "generate_report_failed",
      err instanceof Error ? err.message : "Could not generate report.",
      "Try again shortly.",
    );
  }
}
