import { config } from "@/lib/config";
import { ReportSchema, type Answer, type Question, type Report } from "@/lib/contracts";
import { computeMissingPoints, effectiveMarks } from "@/lib/logic/marks";
import { callGeminiStructured } from "./call";
import { buildReportPrompt, REPORT_SYSTEM } from "./prompts";

/**
 * Generates deterministic teacher-grounded feedback when Gemini key is absent
 * (DEMO_MODE) so every student report renders smoothly offline.
 */
function buildFallbackReport(questions: Question[], answers: Answer[]): Report {
  const ansByQ = new Map(answers.map((a) => [a.question_id, a]));
  const scored = questions.map((q) => {
    const ans = ansByQ.get(q.id);
    const marks = ans ? effectiveMarks(ans) : 0;
    const pct = q.max_marks > 0 ? marks / q.max_marks : 0;
    const missed = ans ? computeMissingPoints(ans.grade, q.rubric) : q.rubric;
    return { q, ans, marks, pct, missed };
  });

  const strong = scored.filter((s) => s.pct >= 0.75);
  const weak = [...scored].sort((a, b) => a.pct - b.pct).filter((s) => s.pct < 0.75);

  const strengths: string[] = [];
  if (strong.length > 0) {
    strengths.push(
      `Strong grasp of ${strong
        .slice(0, 2)
        .map((s) => s.q.topic)
        .join(" and ")}, scoring ${strong[0]?.marks}/${strong[0]?.q.max_marks} on Q${strong[0]?.q.number}.`,
    );
  } else {
    strengths.push("Attempted key definitions across the paper.");
  }

  const gaps = weak.slice(0, 3).map((s) => ({
    topic: s.q.topic,
    issue:
      s.missed[0]?.text ??
      (s.ans?.attempted === false ? "Question was left unattempted." : "Incomplete supporting details."),
    next_step: `Revise ${s.q.topic} and practice writing a structured answer covering all ${s.q.rubric.length} rubric points.`,
  }));

  const per_question = scored.map((s) => ({
    number: s.q.number,
    feedback:
      s.ans?.attempted === false
        ? `No answer was found for ${s.q.topic}. Review the core concept and attempt every question.`
        : s.missed.length === 0
          ? `Well done — you covered every rubric point for ${s.q.topic}.`
          : `Good effort on ${s.q.topic}. Next time, include: ${s.missed[0]?.text.toLowerCase()}.`,
  }));

  return { strengths, gaps, per_question };
}

export async function generateStudentReport(params: {
  examTitle: string;
  studentId: string;
  studentName: string;
  questions: Question[];
  answers: Answer[];
}): Promise<Report> {
  if (!config.gemini.apiKey) {
    return buildFallbackReport(params.questions, params.answers);
  }

  const ansByQ = new Map(params.answers.map((a) => [a.question_id, a]));
  const summaryLines = params.questions
    .sort((a, b) => a.number - b.number)
    .map((q) => {
      const ans = ansByQ.get(q.id);
      const marks = ans ? effectiveMarks(ans) : 0;
      const missed = ans
        ? computeMissingPoints(ans.grade, q.rubric)
            .map((m) => m.text)
            .join("; ")
        : "Not attempted";
      return `Q${q.number} (${q.topic}): ${marks}/${q.max_marks}. Missed: ${missed || "None"}`;
    })
    .join("\n");

  return callGeminiStructured({
    pass: "report",
    model: config.gemini.textModel,
    systemInstruction: REPORT_SYSTEM,
    prompt: buildReportPrompt(params.examTitle, params.studentName, summaryLines),
    schema: ReportSchema,
    studentId: params.studentId,
  });
}
