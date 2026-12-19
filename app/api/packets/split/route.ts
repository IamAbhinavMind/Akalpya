import { NextResponse } from "next/server";
import { splitScannedPacket } from "@/lib/ai/packet-split";
import { PacketSplitRequestSchema } from "@/lib/contracts";
import { apiError, checkRateLimit, parseBody } from "@/lib/server/http";

export const maxDuration = 300;

export async function POST(request: Request) {
  const limited = checkRateLimit(request, "packet-split", 8);
  if (limited) return limited;

  const { data, error } = await parseBody(request, PacketSplitRequestSchema);
  if (error) return error;

  try {
    const result = await splitScannedPacket({
      images: data.images.map((img) => ({
        pageNo: img.page_no,
        mimeType: img.mimeType,
        dataBase64: img.dataBase64,
      })),
      pagesPerStudentHint: data.pages_per_student_hint,
    });
    return NextResponse.json(result);
  } catch (err) {
    return apiError(
      502,
      "packet_split_failed",
      err instanceof Error ? err.message : "Could not split the uploaded packet.",
      "Verify the PDF pages are legible or adjust pages per student manually.",
    );
  }
}
