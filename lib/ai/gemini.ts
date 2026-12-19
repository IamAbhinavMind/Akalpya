import { GoogleGenAI } from "@google/genai";
import { zodToJsonSchema } from "zod-to-json-schema";
import type { z } from "zod";
import { config } from "@/lib/config";

export interface InlineImagePart {
  mimeType: string;
  dataBase64: string;
}

export interface GeminiJsonResult {
  text: string;
  inputTokens: number | null;
  outputTokens: number | null;
}

let cachedClient: GoogleGenAI | null = null;

function getClient(): GoogleGenAI {
  if (!config.gemini.apiKey) {
    throw new Error("GEMINI_API_KEY is not configured");
  }
  if (!cachedClient) {
    cachedClient = new GoogleGenAI({ apiKey: config.gemini.apiKey });
  }
  return cachedClient;
}

/**
 * Generates structured JSON using @google/genai `responseJsonSchema`
 * derived directly from the zod contract (per current Gemini structured-output docs).
 */
export async function generateStructuredJson(params: {
  model: string;
  systemInstruction: string;
  prompt: string;
  schema: z.ZodTypeAny;
  images?: InlineImagePart[];
  abortSignal?: AbortSignal;
}): Promise<GeminiJsonResult> {
  const ai = getClient();
  const rawSchema = zodToJsonSchema(params.schema, {
    target: "jsonSchema7",
    $refStrategy: "none",
  });
  // Remove top-level $schema key so Gemini accepts the JSON schema cleanly
  const cleanSchema: Record<string, unknown> = { ...(rawSchema as Record<string, unknown>) };
  delete cleanSchema.$schema;

  const parts: Array<
    { text: string } | { inlineData: { mimeType: string; data: string } }
  > = [];

  if (params.images && params.images.length > 0) {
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

  const response = await ai.models.generateContent({
    model: params.model,
    contents: [{ role: "user", parts }],
    config: {
      systemInstruction: params.systemInstruction,
      responseMimeType: "application/json",
      responseJsonSchema: cleanSchema,
      temperature: 0.1,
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
}

/**
 * Generates embeddings using `gemini-embedding-001` with configurable
 * outputDimensionality (default 768 per PRD §6.3).
 */
export async function generateEmbeddings(texts: string[]): Promise<number[][]> {
  if (texts.length === 0) return [];
  const ai = getClient();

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
