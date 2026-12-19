import { config } from "@/lib/config";
import { RubricDraftSchema, type RubricDraft } from "@/lib/contracts";
import { callGeminiStructured } from "./call";
import { buildRubricDraftPrompt, RUBRIC_DRAFT_SYSTEM } from "./prompts";

function splitMarksEvenly(maxMarks: number, count: number): number[] {
  const halfUnits = Math.round(maxMarks * 2);
  const base = Math.floor(halfUnits / count);
  let rem = halfUnits - base * count;
  const out: number[] = [];
  for (let i = 0; i < count; i++) {
    const units = base + (rem > 0 ? 1 : 0);
    if (rem > 0) rem -= 1;
    out.push(units / 2);
  }
  return out.filter((v) => v > 0);
}

export async function draftRubricFromModelAnswer(params: {
  prompt: string;
  modelAnswer: string;
  maxMarks: number;
}): Promise<RubricDraft> {
  if (!config.gemini.apiKey) {
    // Clean deterministic split when offline / DEMO_MODE
    const sentences = params.modelAnswer
      .split(/[.!?]+/)
      .map((s) => s.trim())
      .filter((s) => s.length > 8);
    const desired = Math.min(4, Math.max(2, sentences.length));
    const marks = splitMarksEvenly(params.maxMarks, desired);
    const points = marks.map((m, idx) => ({
      text: (sentences[idx] ?? `Key concept ${idx + 1} from the model answer`).slice(0, 140),
      marks: m,
    }));
    return { points };
  }

  return callGeminiStructured({
    pass: "rubric",
    model: config.gemini.textModel,
    systemInstruction: RUBRIC_DRAFT_SYSTEM,
    prompt: buildRubricDraftPrompt(params.prompt, params.modelAnswer, params.maxMarks),
    schema: RubricDraftSchema,
  });
}
