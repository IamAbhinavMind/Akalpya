import pLimit from "p-limit";
import pRetry, { AbortError } from "p-retry";
import type { z } from "zod";
import { config } from "@/lib/config";
import type { AiPass } from "@/lib/contracts";
import { getRepo } from "@/lib/repo";
import {
  formatGeminiError,
  generateStructuredJson,
  type GeminiContentPart,
  type InlineImagePart,
} from "./gemini";

const geminiLimiter = pLimit(config.gemini.concurrency);

function isRetryableStatus(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return /\b(429|503|RESOURCE_EXHAUSTED|UNAVAILABLE|overloaded|rate limit)\b/i.test(msg);
}

function extractJson(text: string): unknown {
  const trimmed = text.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced?.[1]?.trim() ?? trimmed;
  return JSON.parse(candidate);
}

export interface CallGeminiStructuredOptions<T extends z.ZodTypeAny> {
  pass: AiPass;
  model: string;
  systemInstruction: string;
  prompt: string;
  schema: T;
  images?: InlineImagePart[];
  contentParts?: GeminiContentPart[];
  apiKeyOverride?: string;
  studentId?: string | null;
  answerId?: string | null;
}

/**
 * Single choke-point for all Gemini structured-output calls (PRD §6.2):
 * - Global concurrency limit of 3
 * - Timeout per call
 * - 2 retries on 429 / 503 with exponential backoff + jitter
 * - Zod validation
 * - 1 repair retry appending the validation error
 * - Logs every call in `ai_runs`
 */
export async function callGeminiStructured<T extends z.ZodTypeAny>(
  opts: CallGeminiStructuredOptions<T>,
): Promise<z.infer<T>> {
  const repo = getRepo();
  const startedAt = Date.now();
  let lastRawText = "";
  let lastInputTokens: number | null = null;
  let lastOutputTokens: number | null = null;

  const executeAttempt = async (promptText: string) => {
    return geminiLimiter(() =>
      pRetry(
        async () => {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), config.gemini.timeoutMs);
          try {
            return await generateStructuredJson({
              model: opts.model,
              systemInstruction: opts.systemInstruction,
              prompt: promptText,
              schema: opts.schema,
              images: opts.images,
              contentParts: opts.contentParts,
              apiKeyOverride: opts.apiKeyOverride,
              abortSignal: controller.signal,
            });
          } catch (err) {
            if (!isRetryableStatus(err)) {
              throw new AbortError(err instanceof Error ? err.message : String(err));
            }
            throw err;
          } finally {
            clearTimeout(timer);
          }
        },
        {
          retries: 2,
          factor: 2,
          minTimeout: 800,
          randomize: true,
        },
      ),
    );
  };

  try {
    const first = await executeAttempt(opts.prompt);
    lastRawText = first.text;
    lastInputTokens = first.inputTokens;
    lastOutputTokens = first.outputTokens;

    let firstError = "";
    try {
      const parsedJson = extractJson(first.text);
      const checked = opts.schema.safeParse(parsedJson);
      if (checked.success) {
        await repo.logAiRun({
          student_id: opts.studentId ?? null,
          answer_id: opts.answerId ?? null,
          pass: opts.pass,
          model: first.modelUsed,
          prompt_version: config.promptVersion,
          latency_ms: Date.now() - startedAt,
          input_tokens: lastInputTokens,
          output_tokens: lastOutputTokens,
          ok: true,
          error: null,
          raw: parsedJson,
        });
        return checked.data;
      }
      firstError = checked.error.issues
        .map((i) => `${i.path.join(".") || "root"}: ${i.message}`)
        .join("; ");
    } catch (parseErr) {
      firstError = parseErr instanceof Error ? parseErr.message : "Invalid JSON";
    }

    // One repair retry with validation error appended (PRD §6.2)
    const repairPrompt = `${opts.prompt}\n\nYour previous output failed validation:\n${firstError}\n\nPrevious output:\n${first.text}\n\nReturn ONLY corrected JSON strictly matching the schema.`;
    const repaired = await executeAttempt(repairPrompt);
    lastRawText = repaired.text;
    lastInputTokens = (lastInputTokens ?? 0) + (repaired.inputTokens ?? 0);
    lastOutputTokens = (lastOutputTokens ?? 0) + (repaired.outputTokens ?? 0);

    const repairedJson = extractJson(repaired.text);
    const repairedCheck = opts.schema.safeParse(repairedJson);
    if (!repairedCheck.success) {
      const repairError = repairedCheck.error.issues
        .map((i) => `${i.path.join(".") || "root"}: ${i.message}`)
        .join("; ");
      throw new Error(`Repair validation failed: ${repairError}`);
    }

    await repo.logAiRun({
      student_id: opts.studentId ?? null,
      answer_id: opts.answerId ?? null,
      pass: opts.pass,
      model: repaired.modelUsed,
      prompt_version: config.promptVersion,
      latency_ms: Date.now() - startedAt,
      input_tokens: lastInputTokens,
      output_tokens: lastOutputTokens,
      ok: true,
      error: null,
      raw: repairedJson,
    });

    return repairedCheck.data;
  } catch (err) {
    const message = formatGeminiError(err);
    await repo.logAiRun({
      student_id: opts.studentId ?? null,
      answer_id: opts.answerId ?? null,
      pass: opts.pass,
      model: opts.model,
      prompt_version: config.promptVersion,
      latency_ms: Date.now() - startedAt,
      input_tokens: lastInputTokens,
      output_tokens: lastOutputTokens,
      ok: false,
      error: message,
      raw: lastRawText ? { raw_text: lastRawText.slice(0, 4000) } : null,
    });
    throw err;
  }
}
