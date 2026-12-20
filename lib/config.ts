function parseNumberEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export const config = {
  demoMode: process.env.DEMO_MODE === "1" || (!process.env.SUPABASE_URL && process.env.DEMO_MODE !== "0"),
  promptVersion: process.env.PROMPT_VERSION ?? "v1",
  gemini: {
    apiKey: process.env.GEMINI_API_KEY ?? "",
    visionModel: process.env.GEMINI_VISION_MODEL ?? "gemini-3.8-flash",
    textModel: process.env.GEMINI_TEXT_MODEL ?? "gemini-3.8-flash",
    embedModel: process.env.GEMINI_EMBED_MODEL ?? "gemini-embedding-001",
    embedDimensions: parseNumberEnv("EMBED_DIMENSIONS", 768),
    timeoutMs: parseNumberEnv("GEMINI_TIMEOUT_MS", 90_000),
    concurrency: 3,
  },
  thresholds: {
    confidence: parseNumberEnv("CONFIDENCE_THRESHOLD", 0.65),
    legibility: parseNumberEnv("LEGIBILITY_THRESHOLD", 0.6),
    illegibleTokenLimit: parseNumberEnv("ILLEGIBLE_TOKEN_LIMIT", 3),
    similarity: parseNumberEnv("SIMILARITY_THRESHOLD", 0.92),
    similarityMinWords: parseNumberEnv("SIMILARITY_MIN_WORDS", 25),
  },
  upload: {
    maxFileSizeBytes: 250 * 1024 * 1024, // 250 MB supports 100–1,000-page PDFs
    maxPagesPerStudent: 1000,
    maxDimensionPx: 2000,
    jpegQuality: 0.85,
  },
  passcode: process.env.APP_PASSCODE ?? "",
} as const;

export function isSupabaseConfigured(): boolean {
  return Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
}

export function isDemoMode(): boolean {
  if (process.env.DEMO_MODE === "1") return true;
  if (process.env.DEMO_MODE === "0") return false;
  return !isSupabaseConfigured();
}
