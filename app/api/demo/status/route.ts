import { NextResponse } from "next/server";
import { config } from "@/lib/config";

export async function GET() {
  return NextResponse.json({
    gemini_configured: Boolean(config.gemini.apiKey.trim()),
    vision_model: config.gemini.visionModel,
    text_model: config.gemini.textModel,
  });
}
