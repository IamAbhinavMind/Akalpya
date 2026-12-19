import { config } from "@/lib/config";
import { TranscriptionSchema, type Question, type Transcription } from "@/lib/contracts";
import { callGeminiStructured } from "./call";
import type { InlineImagePart } from "./gemini";
import { buildTranscribePrompt, TRANSCRIBE_SYSTEM } from "./prompts";

export async function transcribeStudentSheets(params: {
  studentId: string;
  questions: Question[];
  images: InlineImagePart[];
}): Promise<Transcription> {
  return callGeminiStructured({
    pass: "transcribe",
    model: config.gemini.visionModel,
    systemInstruction: TRANSCRIBE_SYSTEM,
    prompt: buildTranscribePrompt(params.questions),
    schema: TranscriptionSchema,
    images: params.images,
    studentId: params.studentId,
  });
}
