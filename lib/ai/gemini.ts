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
  modelUsed: string;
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

function extractSuggestedModel(errMessage: string): string | null {
  const match = errMessage.match(/use\s+models\/(gemini-[a-z0-9.\-]+)/i);
  return match?.[1] ?? null;
}

/**
 * Formats raw Gemini SDK error strings into plain human-readable text.
 */
export function formatGeminiError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  try {
    const parsed = JSON.parse(raw) as { error?: { message?: string; status?: string } };
    if (parsed?.error?.message) {
      return parsed.error.message;
    }
  } catch {
    // Not raw JSON
  }
  return raw;
}

async function discoverFlashModel(ai: GoogleGenAI): Promise<string | null> {
  try {
    const pager = await ai.models.list();
    const candidates: string[] = [];
    for await (const m of pager) {
      const name = (m.name ?? "").replace(/^models\//, "");
      if (
        /^gemini-[0-9.]+-flash/i.test(name) &&
        !/preview|exp|lite|thinking|tts|image|audio/i.test(name)
      ) {
        candidates.push(name);
      }
    }
    candidates.sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
    return candidates[0] ?? null;
  } catch {
    return null;
  }
}

/**
 * Generates structured JSON using @google/genai `responseJsonSchema`
 * derived directly from the zod contract.
 * Automatically falls back across active Flash models (starting with gemini-3.8-flash),
 * honors any replacement model suggested by Google's 404 message, and discovers an
 * available Flash model via `models.list()` if all hardcoded IDs are retired.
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

  const tried = new Set<string>();
  const queue = Array.from(
    new Set([params.model, "gemini-3.8-flash", "gemini-2.5-flash"].filter(Boolean)),
  );
  let discoveredOnce = false;
  let lastErr: unknown = null;

  while (queue.length > 0) {
    const modelId = queue.shift()!;
    if (tried.has(modelId)) continue;
    tried.add(modelId);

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
        modelUsed: modelId,
        inputTokens: usage?.promptTokenCount ?? null,
        outputTokens: usage?.candidatesTokenCount ?? null,
      };
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isModelIssue = /\b(404|NOT_FOUND|no longer available|not found|unsupported|model.*not available)\b/i.test(msg);
      if (!isModelIssue) throw err;

      const suggested = extractSuggestedModel(msg);
      if (suggested && !tried.has(suggested)) {
        queue.unshift(suggested);
      } else if (queue.length === 0 && !discoveredOnce) {
        discoveredOnce = true;
        const discovered = await discoverFlashModel(ai);
        if (discovered && !tried.has(discovered)) {
          queue.push(discovered);
        }
      }
    }
  }

  throw new Error(formatGeminiError(lastErr));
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
