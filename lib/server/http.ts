import { NextResponse } from "next/server";
import type { z } from "zod";
import type { ApiError } from "@/lib/contracts";

export function apiError(
  status: number,
  code: string,
  message: string,
  hint: string,
): NextResponse<ApiError> {
  return NextResponse.json({ error: { code, message, hint } }, { status });
}

export async function parseBody<T extends z.ZodTypeAny>(
  request: Request,
  schema: T,
): Promise<{ data: z.infer<T>; error: null } | { data: null; error: NextResponse<ApiError> }> {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return {
      data: null,
      error: apiError(400, "invalid_json", "Request body is not valid JSON.", "Send a JSON object with the required fields."),
    };
  }

  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    const field = first?.path.join(".") || "body";
    return {
      data: null,
      error: apiError(
        400,
        "validation_error",
        `Invalid ${field}: ${first?.message ?? "check your input"}.`,
        "Fix the highlighted field and submit again.",
      ),
    };
  }

  return { data: parsed.data, error: null };
}

// Simple in-memory rate limiter (10 req / min / IP) per PRD §5.3
const rateBuckets = new Map<string, number[]>();

export function checkRateLimit(
  request: Request,
  keyPrefix: string,
  limit = 10,
  windowMs = 60_000,
): NextResponse<ApiError> | null {
  const forwarded = request.headers.get("x-forwarded-for");
  const ip = forwarded?.split(",")[0]?.trim() ?? "local";
  const key = `${keyPrefix}:${ip}`;
  const now = Date.now();
  const recent = (rateBuckets.get(key) ?? []).filter((ts) => now - ts < windowMs);

  if (recent.length >= limit) {
    return apiError(
      429,
      "rate_limited",
      "Too many processing requests in a short time.",
      "Wait a minute before retrying so Gemini quota is protected.",
    );
  }

  recent.push(now);
  rateBuckets.set(key, recent);
  return null;
}
