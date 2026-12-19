import { config } from "@/lib/config";
import {
  PacketSplitAiOutputSchema,
  type PacketPageMeta,
  type PacketSplitResponse,
} from "@/lib/contracts";
import { groupPagesIntoPackets } from "@/lib/logic/eval";
import { callGeminiStructured } from "./call";
import type { InlineImagePart } from "./gemini";

const SPLIT_SYSTEM =
  "You are detecting student answer-sheet boundaries inside a scanned multi-student exam PDF packet. Return only JSON matching the schema.";

function buildSplitPrompt(pageNos: number[]): string {
  return `You are given ${pageNos.length} scanned answer-sheet pages in order: pages ${pageNos.join(", ")}.

For EACH page in exact order:
- Set is_new_student = true for page 1, and true on any page that begins a DIFFERENT student's script (for example a header containing a new Name, Roll No, Registration No, or Q1 starting at the top of a cover sheet).
- Set is_new_student = false for continuation pages belonging to the same student.
- Extract detected_name and detected_roll_no if visible in the page header; otherwise null.
- Give confidence from 0 to 1 for your boundary decision.
Return only JSON matching the schema.`;
}

function heuristicSplit(
  pageNos: number[],
  pagesPerStudentHint = 2,
): PacketPageMeta[] {
  const step = Math.max(1, pagesPerStudentHint);
  return pageNos.map((pageNo, idx) => ({
    page_no: pageNo,
    is_new_student: idx % step === 0,
    detected_name: idx % step === 0 ? `Student ${Math.floor(idx / step) + 1}` : null,
    detected_roll_no:
      idx % step === 0
        ? `PKT-${String(Math.floor(idx / step) + 1).padStart(2, "0")}`
        : null,
    confidence: 0.72,
  }));
}

export async function splitScannedPacket(params: {
  images: Array<InlineImagePart & { pageNo: number }>;
  pagesPerStudentHint?: number;
}): Promise<PacketSplitResponse> {
  const pageNos = params.images.map((i) => i.pageNo);

  if (!config.gemini.apiKey) {
    const pages = heuristicSplit(pageNos, params.pagesPerStudentHint ?? 2);
    return {
      mode: "heuristic_preview",
      total_pages: pages.length,
      groups: groupPagesIntoPackets(pages),
    };
  }

  const aiResult = await callGeminiStructured({
    pass: "transcribe",
    model: config.gemini.visionModel,
    systemInstruction: SPLIT_SYSTEM,
    prompt: buildSplitPrompt(pageNos),
    schema: PacketSplitAiOutputSchema,
    images: params.images.map((i) => ({
      mimeType: i.mimeType,
      dataBase64: i.dataBase64,
    })),
  });

  // Ensure exact page coverage even if model skipped one
  const aiByPage = new Map(aiResult.pages.map((p) => [p.page_no, p]));
  const normalized: PacketPageMeta[] = pageNos.map((pageNo, idx) => {
    const hit = aiByPage.get(pageNo);
    if (hit) return hit;
    return {
      page_no: pageNo,
      is_new_student: idx === 0,
      detected_name: null,
      detected_roll_no: null,
      confidence: 0.4,
    };
  });

  return {
    mode: "gemini_live",
    total_pages: normalized.length,
    groups: groupPagesIntoPackets(normalized),
  };
}
