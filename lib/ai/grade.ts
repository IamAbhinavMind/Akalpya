import { config } from "@/lib/config";
import { GradeSchema, type Grade, type Question } from "@/lib/contracts";
import { callGeminiStructured } from "./call";
import { buildGradePrompt, GRADE_SYSTEM } from "./prompts";

export async function gradeAnswerText(params: {
  studentId: string;
  answerId: string | null;
  question: Question;
  transcript: string;
}): Promise<Grade> {
  return callGeminiStructured({
    pass: "grade",
    model: config.gemini.textModel,
    systemInstruction: GRADE_SYSTEM,
    prompt: buildGradePrompt(params.question, params.transcript),
    schema: GradeSchema,
    studentId: params.studentId,
    answerId: params.answerId,
  });
}
