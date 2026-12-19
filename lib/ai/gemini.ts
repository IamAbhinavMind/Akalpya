import { GoogleGenAI } from "@google/genai";
import { zodToJsonSchema } from "zod-to-json-schema";
import type { z } from "zod";
import { config } from "@/lib/config";

export interface InlineImagePart {
  mimeType: string;
  dataBase64: string;
}

export type GeminiContentPart =
  | { text: string }
  | { inlineData: { mimeType: string; data: string } };

export interface GeminiJsonResult {
  text: string;
  inputTokens: number | null;
  outputTokens: number | null;
}

let cachedClient: GoogleGenAI | null = null;
let cachedKey = "";

export function getGeminiApiKey(override?: string): string {
  const trimmedOverride = override?.trim();
  if (trimmedOverride) return trimmedOverride;
  return config.gemini.apiKey.trim();
}

function getClient(apiKeyOverride?: string): GoogleGenAI {
  const key = getGeminiApiKey(apiKeyOverride);
  if (!key) {
    throw new Error("GEMINI_API_KEY is not configured");
  }
  if (apiKeyOverride?.trim()) {
    // Ephemeral per-request client; never cache user-supplied keys
    return new GoogleGenAI({ apiKey: key });
  }
  if (!cachedClient || cachedKey !== key) {
    cachedClient = new GoogleGenAI({ apiKey: key });
    cachedKey = key;
  }
  return cachedClient;
}

function sanitizeJsonSchema(node: unknown): unknown {
  if (Array.isArray(node)) {
    return node.map(sanitizeJsonSchema);
  }
  if (node && typeof node === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
      if (k === "$schema" || k === "additionalProperties" || k === "default") {
        continue;
      }
      out[k] = sanitizeJsonSchema(v);
    }
    return out;
  }
  return node;
}

/**
 * Generates structured JSON using @google/genai `responseJsonSchema`
 * derived directly from the zod contract. Supports both raw `images` and
 * explicitly labeled `contentParts` (e.g. Question Paper vs Student Sheet).
 */
export async function generateStructuredJson(params: {
  model: string;
  systemInstruction: string;
  prompt: string;
  schema: z.ZodTypeAny;
  images?: InlineImagePart[];
  contentParts?: GeminiContentPart[];
  apiKeyOverride?: string;
  abortSignal?: AbortSignal;
}): Promise<GeminiJsonResult> {
  const ai = getClient(params.apiKeyOverride);
  const rawSchema = zodToJsonSchema(params.schema, {
    target: "jsonSchema7",
    $refStrategy: "none",
  });
  const cleanSchema = sanitizeJsonSchema(rawSchema) as Record<string, unknown>;

  const parts: GeminiContentPart[] = [];

  if (params.contentParts && params.contentParts.length > 0) {
    parts.push(...params.contentParts);
  } else if (params.images && params.images.length > 0) {
    for (const img of params.images) {
      parts.push({
        inlineData: {
          mimeType: img.mimeType,
          data: img.dataBase64,
        },
      });
    }
  }
  parts.push({ text: params.prompt });

  const candidateModels = Array.from(
    new Set([params.model, "gemini-2.5-flash", "gemini-2.0-flash"].filter(Boolean)),
  );

  let lastErr: unknown = null;
  for (const modelId of candidateModels) {
    try {
      const response = await ai.models.generateContent({
        model: modelId,
        contents: [{ role: "user", parts }],
        config: {
          systemInstruction: params.systemInstruction,
          responseMimeType: "application/json",
          responseJsonSchema: cleanSchema,
          temperature: 0.05,
          abortSignal: params.abortSignal,
        },
      });

      const text = response.text ?? "";
      const usage = response.usageMetadata;

      return {
        text,
        inputTokens: usage?.promptTokenCount ?? null,
        outputTokens: usage?.candidatesTokenCount ?? null,
      };
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      // Only fall back to next model if the model ID isn't found/supported or unavailable
      const isModelIssue = /\b(404|NOT_FOUND|not found|unsupported|model.*not available)\b/i.test(msg);
      if (!isModelIssue) throw err;
    }
  }

  throw lastErr instanceof Error ? lastErr : new Error("All configured Gemini models failed.");
}

/**
 * Generates embeddings using `gemini-embedding-001` with configurable
 * outputDimensionality (default 768 per PRD §6.3).
 */
export async function generateEmbeddings(
  texts: string[],
  apiKeyOverride?: string,
): Promise<number[][]> {
  if (texts.length === 0) return [];
  const ai = getClient(apiKeyOverride);

  const response = await ai.models.embedContent({
    model: config.gemini.embedModel,
    contents: texts,
    config: {
      outputDimensionality: config.gemini.embedDimensions,
      taskType: "SEMANTIC_SIMILARITY",
    },
  });

  const embeddings = response.embeddings ?? [];
  return embeddings.map((e) => e.values ?? []);
}
