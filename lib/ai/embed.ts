import { config } from "@/lib/config";
import { buildLocalEmbedding } from "@/lib/logic/similarity";
import { getRepo } from "@/lib/repo";
import { generateEmbeddings } from "./gemini";

/**
 * Generates embeddings via Gemini when configured; falls back cleanly to
 * deterministic local embeddings when no API key is set (e.g. DEMO_MODE).
 */
export async function embedTranscripts(params: {
  texts: string[];
  studentId?: string | null;
}): Promise<number[][]> {
  if (params.texts.length === 0) return [];

  if (!config.gemini.apiKey) {
    return params.texts.map((t) => buildLocalEmbedding(t));
  }

  const repo = getRepo();
  const startedAt = Date.now();
  try {
    const vectors = await generateEmbeddings(params.texts);
    await repo.logAiRun({
      student_id: params.studentId ?? null,
      answer_id: null,
      pass: "embed",
      model: config.gemini.embedModel,
      prompt_version: config.promptVersion,
      latency_ms: Date.now() - startedAt,
      input_tokens: null,
      output_tokens: null,
      ok: true,
      error: null,
      raw: { count: params.texts.length, dimensions: vectors[0]?.length ?? 0 },
    });
    return vectors;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await repo.logAiRun({
      student_id: params.studentId ?? null,
      answer_id: null,
      pass: "embed",
      model: config.gemini.embedModel,
      prompt_version: config.promptVersion,
      latency_ms: Date.now() - startedAt,
      input_tokens: null,
      output_tokens: null,
      ok: false,
      error: message,
      raw: null,
    });
    throw err;
  }
}
